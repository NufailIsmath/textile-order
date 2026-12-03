import { expect, test, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOTS = path.resolve(process.cwd(), 'screenshots')
fs.mkdirSync(SHOTS, { recursive: true })

// Screenshots are meant for humans: render at 2x.
test.use({ deviceScaleFactor: 2 })

const STORAGE_KEY = 'textile-ledger:v1'
const OVER_LIMIT = ['Heritage Sarees', 'Silk Route Garments']

async function shot(page: Page, name: string) {
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true })
}

/** Fresh seed data: clear storage, then reload so the app re-seeds. */
async function freshApp(page: Page, hash = '/') {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto(`/#${hash}`)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

async function go(page: Page, hash: string) {
  await page.goto(`/#${hash}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

const customerRow = (page: Page, name: string) => page.getByTestId('customer-row').filter({ hasText: name })

/** Parse a CSS color (rgb[a] or oklch) and decide whether it is a red tint. */
async function isRedBackground(row: Locator): Promise<boolean> {
  const bg = await row.evaluate((el) => getComputedStyle(el).backgroundColor)
  const nums = (bg.match(/[\d.]+/g) ?? []).map(Number)
  if (bg.startsWith('oklch')) {
    const [l, c, h] = nums
    return c > 0.005 && l < 0.995 && (h <= 40 || h >= 340)
  }
  if (bg.startsWith('oklab')) {
    // oklab(L a b): positive a = red/magenta direction
    const [l, a] = nums
    return l < 0.995 && a > 0.005
  }
  if (bg.startsWith('rgb')) {
    const [r, g, b, a = 1] = nums
    return a > 0 && r > g + 5 && r > b + 5
  }
  return false
}

async function exceededNames(page: Page) {
  const rows = page.locator('[data-testid="customer-row"][data-limit-status="exceeded"]')
  const names: string[] = []
  for (const r of await rows.all()) names.push(((await r.locator('td').first().locator('div').first().textContent()) ?? '').trim())
  return names.sort()
}

async function openCustomer(page: Page, name: string) {
  await go(page, '/customers')
  await customerRow(page, name).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name)
}

const headerStatus = (page: Page) => page.getByRole('heading', { level: 1 }).locator('[data-limit-status]')

test.beforeEach(async ({ page }) => {
  await freshApp(page)
})

test('dashboard loads with stat cards', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
  for (const label of ['Total outstanding', 'Grace period exceeded', 'Over limit', 'Collected this month']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
  }
  // "Over limit" card shows 2 seeded customers
  const overLimitCard = page.getByText('Over limit', { exact: true }).locator('xpath=ancestor::div[2]')
  await expect(overLimitCard).toContainText('2')
  await expect(page.getByText('Customers needing attention')).toBeVisible()
  await expect(page.getByText('Receivables aging')).toBeVisible()
  await shot(page, '01-dashboard.png')
})

test('customers list shows exactly the over-limit customers in red', async ({ page }) => {
  await go(page, '/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(10)
  expect(await exceededNames(page)).toEqual(OVER_LIMIT)

  for (const row of await page.getByTestId('customer-row').all()) {
    const status = await row.getAttribute('data-limit-status')
    const red = await isRedBackground(row)
    if (status === 'exceeded') {
      await expect(row).toHaveClass(/row-exceeded/)
      expect(red, `${await row.textContent()} should be red`).toBe(true)
    } else {
      await expect(row).not.toHaveClass(/row-exceeded/)
      expect(red, `${await row.textContent()} should not be red`).toBe(false)
    }
  }
  // near-limit customers
  for (const n of ['Royal Weave Boutique', 'Blue Loom Fashions', 'Elite Uniforms']) {
    await expect(customerRow(page, n)).toHaveAttribute('data-limit-status', 'warning')
  }
  // filter: Limit exceeded
  await page.getByLabel('Filter', { exact: true }).selectOption('exceeded')
  await expect(page.getByTestId('customer-row')).toHaveCount(2)
  await page.getByLabel('Filter', { exact: true }).selectOption('all')
  await shot(page, '02-customers.png')

  // detail of an over-limit customer
  await customerRow(page, 'Silk Route Garments').click()
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'exceeded')
  await expect(page.getByRole('alert').filter({ hasText: 'Maximum purchase limit reached' })).toBeVisible()
  await shot(page, '03-customer-detail-over-limit.png')
})

test('create a new customer with limit and grace period', async ({ page }) => {
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).first().click()
  const dlg = page.getByRole('dialog', { name: 'New customer' })
  await expect(dlg).toBeVisible()

  // validation: name required
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(dlg.getByText('Customer name is required')).toBeVisible()

  await dlg.getByLabel('Customer / business name').fill('Lotus Linen House')
  await dlg.getByLabel('Contact person').fill('Priya N')
  await dlg.getByLabel(/Maximum purchase limit/).fill('75000')
  await dlg.getByLabel('Grace period (days)').fill('21')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(dlg).toBeHidden()

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Lotus Linen House')
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'ok')
  const profile = page.locator('section').filter({ hasText: 'Credit profile' })
  await expect(profile).toContainText('21 days')
  await expect(profile).toContainText(/75,000/)

  await go(page, '/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(11)
  await expect(customerRow(page, 'Lotus Linen House')).toHaveAttribute('data-limit-status', 'ok')

  // duplicate name rejected
  await page.getByRole('button', { name: '+ New customer' }).first().click()
  const dlg2 = page.getByRole('dialog', { name: 'New customer' })
  await dlg2.getByLabel('Customer / business name').fill('lotus linen house')
  await dlg2.getByRole('button', { name: 'Create customer' }).click()
  await expect(dlg2.getByText('A customer with this name already exists')).toBeVisible()
})

test('order pushing customer over limit warns, turns red; payment breakdown brings it back', async ({ page }) => {
  // Royal Weave: outstanding 150,000 of 180,000 limit (warning)
  await openCustomer(page, 'Royal Weave Boutique')
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'warning')

  await page.getByRole('button', { name: '+ New order' }).first().click()
  const od = page.getByRole('dialog', { name: 'New order' })
  await expect(od).toBeVisible()
  // due date defaults to order date + 45 day grace
  await expect(od.getByText('Grace period: 45 days')).toBeVisible()
  const orderDate = await od.getByLabel('Order date').inputValue()
  const due = await od.getByLabel('Payment due').inputValue()
  expect((Date.parse(due) - Date.parse(orderDate)) / 86_400_000).toBe(45)

  await od.getByLabel('Product 1').fill('Silk satin')
  await od.getByLabel('Quantity 1').fill('20')
  await od.getByLabel('Rate 1').fill('1000')
  const proj = od.getByTestId('limit-projection')
  await expect(proj.locator('[data-limit-status]')).toHaveAttribute('data-limit-status', 'warning') // 170k = 94%
  await od.getByLabel('Rate 1').fill('2000') // 40,000 => 190k of 180k
  await expect(od.getByTestId('order-total')).toContainText('40,000')
  await expect(proj.locator('[data-limit-status]')).toHaveAttribute('data-limit-status', 'exceeded')
  await expect(proj).toContainText('106%')
  await expect(proj).toHaveClass(/bg-red-50/)
  expect(await isRedBackground(proj)).toBe(true)
  await shot(page, '04-new-order-limit-warning.png')

  await od.getByRole('button', { name: /Save anyway \(over limit\)/ }).click()
  await expect(od).toBeHidden()
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'exceeded')
  await expect(page.getByRole('alert').filter({ hasText: 'Maximum purchase limit reached' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'ORD-1024' })).toBeVisible()

  await go(page, '/customers')
  await expect(customerRow(page, 'Royal Weave Boutique')).toHaveAttribute('data-limit-status', 'exceeded')
  expect(await isRedBackground(customerRow(page, 'Royal Weave Boutique'))).toBe(true)
  expect(await exceededNames(page)).toEqual([...OVER_LIMIT, 'Royal Weave Boutique'].sort())

  // Record a payment of 50,000: auto-allocated oldest due first
  await customerRow(page, 'Royal Weave Boutique').click()
  await page.getByRole('button', { name: 'Record payment' }).first().click()
  const pd = page.getByRole('dialog', { name: 'Record payment' })
  await expect(pd).toBeVisible()
  await pd.getByLabel(/Amount received/).fill('50000')
  // ORD-1005 (12 sarees = 102,000, 60,000 paid earlier) balance 42,000, then ORD-1006
  await expect(pd.getByLabel('Apply to ORD-1005')).toHaveValue('42000')
  await expect(pd.getByLabel('Apply to ORD-1006')).toHaveValue('8000')
  await expect(pd.getByLabel('Apply to ORD-1024')).toHaveValue('')
  await expect(pd.getByTestId('unallocated')).toContainText(/\b0(\.00)?\b/)

  // Manual edit of the breakdown: move part to the new order, leave some as advance
  await pd.getByLabel('Apply to ORD-1006').fill('5000')
  await pd.getByLabel('Apply to ORD-1024').fill('1000')
  await expect(pd.getByTestId('unallocated')).toContainText('2,000')
  await pd.getByLabel('Method').selectOption('Cheque')
  await pd.getByLabel(/Reference/).fill('CHQ-777')

  // over-allocation is rejected
  await pd.getByLabel('Apply to ORD-1024').fill('60000')
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd.getByText(/Breakdown exceeds payment|larger than the order balance/)).toBeVisible()
  await pd.getByLabel('Apply to ORD-1024').fill('1000')
  await shot(page, '05-payment-breakdown.png')
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd).toBeHidden()

  // 190,000 - 50,000 = 140,000 of 180,000 = 78% => back to OK (below 80% warning)
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'ok')
  await expect(page.getByRole('alert').filter({ hasText: 'Maximum purchase limit' })).toHaveCount(0)

  // payment breakdown chips on Payments tab
  await page.getByRole('tab', { name: /Payments/ }).click()
  const payRow = page.getByRole('row').filter({ hasText: 'CHQ-777' })
  await expect(payRow).toContainText('ORD-1005')
  await expect(payRow).toContainText('42,000')
  await expect(payRow).toContainText('ORD-1006')
  await expect(payRow).toContainText('5,000')
  await expect(payRow).toContainText('ORD-1024')
  await expect(payRow).toContainText('Advance')

  // Edit breakdown of the saved payment: allocate the advance to ORD-1006
  await payRow.getByRole('button', { name: 'Edit breakdown' }).click()
  const ed = page.getByRole('dialog', { name: 'Edit payment' })
  await expect(ed.getByLabel('Apply to ORD-1006')).toHaveValue('5000')
  await ed.getByLabel('Apply to ORD-1006').fill('7000')
  await expect(ed.getByTestId('unallocated')).toContainText(/\b0(\.00)?\b/)
  await ed.getByRole('button', { name: 'Save changes' }).click()
  await expect(ed).toBeHidden()
  await expect(payRow).toContainText('7,000')
  await expect(payRow).not.toContainText('Advance')

  await go(page, '/customers')
  await expect(customerRow(page, 'Royal Weave Boutique')).not.toHaveAttribute('data-limit-status', 'exceeded')
  expect(await isRedBackground(customerRow(page, 'Royal Weave Boutique'))).toBe(false)
  expect(await exceededNames(page)).toEqual(OVER_LIMIT)
})

test('over-limit customer turns back from red once paid down', async ({ page }) => {
  // Heritage Sarees: outstanding 144,000 of 140,000
  await openCustomer(page, 'Heritage Sarees')
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'exceeded')
  await page.getByRole('button', { name: 'Record payment' }).first().click()
  const pd = page.getByRole('dialog', { name: 'Record payment' })
  await pd.getByLabel(/Amount received/).fill('4000') // exactly at the limit => still red
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd).toBeHidden()
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'exceeded')

  await page.getByRole('button', { name: 'Record payment' }).first().click()
  await pd.getByLabel(/Amount received/).fill('60000')
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd).toBeHidden()
  await expect(headerStatus(page)).toHaveAttribute('data-limit-status', 'ok') // 80k / 140k = 57%

  await go(page, '/customers')
  await expect(customerRow(page, 'Heritage Sarees')).toHaveAttribute('data-limit-status', 'ok')
  expect(await exceededNames(page)).toEqual(['Silk Route Garments'])
})

test('reports tabs render and CSV export downloads', async ({ page }) => {
  await go(page, '/reports')
  const card = page.locator('section').filter({ has: page.getByRole('table') })

  // limits
  await expect(page.getByText('Customer limit & balance report')).toBeVisible()
  await expect(page.getByTestId('report-row')).toHaveCount(10)
  const exceeded = page.locator('[data-testid="report-row"][data-limit-status="exceeded"]')
  await expect(exceeded).toHaveCount(2)
  for (const r of await exceeded.all()) expect(await isRedBackground(r)).toBe(true)
  await shot(page, '06-reports-limits.png')

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
  expect(dl.suggestedFilename()).toMatch(/^limit-report-\d{4}-\d{2}-\d{2}\.csv$/)
  const csv = fs.readFileSync((await dl.path())!, 'utf8')
  const lines = csv.replace(/^﻿/, '').split('\n')
  expect(lines[0]).toContain('Customer,Max limit')
  expect(lines).toHaveLength(11)
  expect(csv).toContain('Silk Route Garments')
  expect(lines.filter((l) => l.includes('LIMIT EXCEEDED'))).toHaveLength(2)

  await page.getByLabel('Only near / over limit').check()
  await expect(page.getByTestId('report-row')).toHaveCount(5)

  // aging
  await page.getByRole('tab', { name: 'Aging' }).click()
  await expect(page.getByText('Receivables aging report')).toBeVisible()
  await expect(card.getByRole('columnheader', { name: '90+ days' })).toBeVisible()
  await expect(card.getByRole('row').filter({ hasText: 'Silk Route Garments' })).toBeVisible()
  await shot(page, '07-reports-aging.png')
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
  expect(dl2.suggestedFilename()).toMatch(/^aging-report-.*\.csv$/)

  // overdue
  await page.getByRole('tab', { name: /Grace period exceeded/ }).click()
  await expect(page.getByText('Grace period exceeded report')).toBeVisible()
  await expect(card.getByText('Total past grace period')).toBeVisible()
  expect(await card.locator('tbody tr').count()).toBeGreaterThan(0)
  await expect(card.locator('tbody')).toContainText('Grace period exceeded')

  // collections
  await page.getByRole('tab', { name: 'Collections' }).click()
  await expect(page.getByText('Payment collections report')).toBeVisible()
  await expect(card.getByText(/Total collected/)).toBeVisible()
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
  expect(dl3.suggestedFilename()).toMatch(/^collections-.*\.csv$/)
})

test('switching limit basis to total purchases changes statuses', async ({ page }) => {
  await go(page, '/settings')
  await page.getByLabel('Compare limit against').selectOption('purchases')
  await go(page, '/customers')
  await expect(page.getByText(/limit compared against total purchases/)).toBeVisible()
  expect(await exceededNames(page)).toEqual([
    'Blue Loom Fashions',
    'Cotton Craft Ltd',
    'Elite Uniforms',
    'Heritage Sarees',
    'Royal Weave Boutique',
    'Silk Route Garments',
  ])
  for (const r of await page.locator('[data-testid="customer-row"][data-limit-status="exceeded"]').all()) {
    expect(await isRedBackground(r)).toBe(true)
  }
  // switch back
  await go(page, '/settings')
  await page.getByLabel('Compare limit against').selectOption('outstanding')
  await go(page, '/customers')
  expect(await exceededNames(page)).toEqual(OVER_LIMIT)
})

test('data persists across reload', async ({ page }) => {
  await go(page, '/settings')
  await expect(page.getByTestId('connection-status')).toContainText('Browser only — no sign-in')
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).first().click()
  const dlg = page.getByRole('dialog', { name: 'New customer' })
  await dlg.getByLabel('Customer / business name').fill('Persisted Prints')
  await dlg.getByLabel(/Maximum purchase limit/).fill('0')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Persisted Prints')

  await go(page, '/settings')
  await page.getByLabel('Compare limit against').selectOption('purchases')
  await page.getByLabel('Business name').fill('Acme Textiles')

  await page.reload()
  await expect(page.getByLabel('Compare limit against')).toHaveValue('purchases')
  await expect(page.getByLabel('Business name')).toHaveValue('Acme Textiles')
  await go(page, '/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(11)
  await expect(customerRow(page, 'Persisted Prints')).toBeVisible()

  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), STORAGE_KEY)
  expect(stored.customers).toHaveLength(11)
  expect(stored.settings.limitBasis).toBe('purchases')
})

test('mobile customers view', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const m = await ctx.newPage()
  await freshApp(m, '/customers')
  await expect(m.getByRole('button', { name: 'Open menu' })).toBeVisible()
  await expect(m.getByTestId('customer-row')).toHaveCount(10)
  expect(await exceededNames(m)).toEqual(OVER_LIMIT)
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page should not scroll horizontally').toBeLessThanOrEqual(1)
  await shot(m, '08-mobile-customers.png')
  await ctx.close()
})

test('grace period exceeded is shown in red for orders and customers, and clears once paid', async ({ page }) => {
  // Blue Loom Fashions: 14-day grace, orders 40 and 22 days old → both past grace
  await openCustomer(page, 'Blue Loom Fashions')
  const alert = page.getByTestId('grace-alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('Grace period exceeded')
  await expect(alert).toContainText('2 orders are past the 14-day grace period')
  expect(await isRedBackground(alert)).toBe(true)

  const headerBadge = page.getByRole('heading', { level: 1 }).getByTestId('grace-exceeded')
  await expect(headerBadge).toHaveText(/Grace period exceeded \(2\)/)
  expect(await isRedBackground(headerBadge)).toBe(true)

  const orderBadges = page.locator('[data-order-status="Overdue"]:visible')
  await expect(orderBadges).toHaveCount(2)
  await expect(orderBadges.first()).toContainText('Grace period exceeded')
  await expect(orderBadges.first()).toContainText('d late')
  expect(await isRedBackground(orderBadges.first())).toBe(true)
  await shot(page, '09-grace-period-exceeded.png')

  // customers list flags it too; a fully-paid customer does not get the flag
  await go(page, '/customers')
  await expect(customerRow(page, 'Blue Loom Fashions').getByTestId('grace-exceeded')).toBeVisible()
  await expect(customerRow(page, 'Prime Tailors').getByTestId('grace-exceeded')).toHaveCount(0)
  await expect(customerRow(page, 'Prime Tailors')).toContainText('On time')

  // pay off the whole balance → flag disappears
  await openCustomer(page, 'Blue Loom Fashions')
  await page.getByRole('button', { name: 'Record payment' }).first().click()
  const dialog = page.getByRole('dialog')
  const outstandingHint = await dialog.getByText(/Currently owes:/).textContent()
  const amount = Number((outstandingHint ?? '').replace(/[^\d.]/g, ''))
  expect(amount).toBeGreaterThan(0)
  await dialog.getByLabel(/Amount received/).fill(String(amount))
  await dialog.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTestId('grace-alert')).toHaveCount(0)
  await expect(page.locator('[data-order-status="Overdue"]')).toHaveCount(0)
})

test('navigation: full-height sidebar, Ctrl+K search, collapse, mobile bottom bar', async ({ page, browser, baseURL }) => {
  // sidebar column fills the whole page, even on long pages
  const sidebar = page.getByTestId('sidebar')
  const [sideH, docH] = await page.evaluate(() => [
    document.querySelector('[data-testid="sidebar"]')!.getBoundingClientRect().height,
    document.documentElement.scrollHeight,
  ])
  expect(sideH).toBeGreaterThanOrEqual(docH - 1)
  expect(await isRedBackground(sidebar)).toBe(false)
  // nav badges: customers needing attention + orders past grace period
  await expect(sidebar.getByRole('link', { name: /Customers/ })).toContainText('6')
  await expect(sidebar.getByRole('link', { name: /Orders/ })).toContainText('9')
  await shot(page, '01-dashboard.png')

  // Ctrl+K search → jump to a customer
  await page.keyboard.press('Control+k')
  const pal = page.getByRole('dialog', { name: 'Search' })
  await expect(pal).toBeVisible()
  await pal.getByRole('combobox').fill('heritage')
  await expect(pal.getByRole('option').first()).toContainText('Heritage Sarees')
  await shot(page, '14-search.png')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Heritage Sarees')

  // search actions: new customer
  await page.keyboard.press('Control+k')
  await pal.getByRole('combobox').fill('new customer')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New customer' })).toBeVisible()
  await page.keyboard.press('Escape')

  // quick new order from sidebar
  await sidebar.getByRole('button', { name: 'Quick new order' }).click()
  await expect(page.getByRole('dialog', { name: 'New order' })).toBeVisible()
  await page.keyboard.press('Escape')

  // collapse to icons; remembered after reload
  await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(sidebar.getByRole('link', { name: 'Reports' })).toBeVisible()
  const w = (await sidebar.boundingBox())!.width
  expect(w).toBeLessThan(100)
  await go(page, '/')
  await shot(page, '15-sidebar-collapsed.png')
  await page.reload()
  expect((await page.getByTestId('sidebar').boundingBox())!.width).toBeLessThan(100)
  await page.getByTestId('sidebar').getByRole('button', { name: 'Expand sidebar' }).click()
  expect((await page.getByTestId('sidebar').boundingBox())!.width).toBeGreaterThan(200)

  // mobile: bottom tab bar navigates
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, baseURL })
  const m = await ctx.newPage()
  await m.goto('/#/')
  const tabs = m.getByRole('navigation', { name: 'Quick navigation' })
  await expect(tabs).toBeVisible()
  await expect(m.getByTestId('sidebar')).toBeHidden()
  await m.screenshot({ path: path.join(SHOTS, '16-mobile-dashboard.png') })
  await tabs.getByRole('link', { name: /Payments/ }).click()
  await expect(m.getByRole('heading', { level: 1 })).toHaveText('Payments')
  await m.getByRole('button', { name: 'Open menu' }).click()
  await expect(m.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Settings' })).toBeVisible()
  await m.screenshot({ path: path.join(SHOTS, '17-mobile-menu.png') })
  await ctx.close()
})

test('new customer with past orders and payments, each with its own date', async ({ page }) => {
  const day = (offset: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  const dlg = page.getByRole('dialog', { name: 'New customer' })
  await dlg.getByLabel('Customer / business name').fill('History Textiles')
  await dlg.getByLabel(/Maximum purchase limit/).fill('100000')
  await dlg.getByLabel('Grace period (days)').fill('20')
  await dlg.getByRole('button', { name: /Add detailed past orders and payments/ }).click()

  // order 1: 60 days ago → past its 20-day grace
  await dlg.getByRole('button', { name: '+ Add order' }).click()
  const o1 = dlg.getByTestId('draft-order').nth(0)
  await o1.getByLabel('Order date').fill(day(-60))
  await expect(o1.getByLabel('Payment due')).toHaveValue(day(-40))
  await o1.getByLabel('Order 1 product 1').fill('Cotton poplin')
  await o1.getByLabel('Order 1 quantity 1').fill('100')
  await o1.getByLabel('Order 1 rate 1').fill('500')
  // order 2: 5 days ago → still in grace, two lines
  await dlg.getByRole('button', { name: '+ Add order' }).click()
  const o2 = dlg.getByTestId('draft-order').nth(1)
  await o2.getByLabel('Order date').fill(day(-5))
  await o2.getByLabel('Order 2 product 1').fill('Silk satin')
  await o2.getByLabel('Order 2 quantity 1').fill('20')
  await o2.getByLabel('Order 2 rate 1').fill('2000')
  await o2.getByRole('button', { name: '+ Add line' }).click()
  await o2.getByLabel('Order 2 product 2').fill('Linen blend')
  await o2.getByLabel('Order 2 quantity 2').fill('10')
  await o2.getByLabel('Order 2 rate 2').fill('1000')

  // payment 30 days ago, 30,000 → applied to order 1 (only order existing then)
  await dlg.getByRole('button', { name: '+ Add payment' }).click()
  const p1 = dlg.getByTestId('draft-payment').nth(0)
  await p1.getByLabel('Payment date').fill(day(-30))
  await p1.getByLabel(/Amount/).fill('30000')
  await p1.getByLabel('Method').selectOption('Cheque')
  await p1.getByLabel('Reference').fill('CHQ-1')

  const summary = dlg.getByTestId('opening-summary')
  await expect(summary).toContainText('100,000') // 50k + 50k ordered
  await expect(summary).toContainText('30,000')
  await expect(summary).toContainText('70,000')
  await expect(summary).toHaveAttribute('data-limit-status', 'ok')
  await shot(page, '26-new-customer-with-history.png')

  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('History Textiles')

  // order 1: 50k - 30k = 20k left, past grace → red
  await expect(page.getByTestId('grace-alert')).toContainText('1 order is past the 20-day grace period')
  await expect(page.getByTestId('grace-alert')).toContainText('20,000')
  const rows = page.locator('tbody tr')
  await expect(rows.filter({ hasText: 'Grace period exceeded' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'In grace period' })).toHaveCount(1)
  // payment breakdown
  await page.getByRole('tab', { name: /Payments/ }).click()
  await expect(page.locator('tbody')).toContainText('CHQ-1')
  await expect(page.locator('tbody')).toContainText('30,000')
  await shot(page, '27-customer-created-with-history.png')

  // starting over the limit is flagged before saving
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  await dlg.getByLabel('Customer / business name').fill('Big Starter')
  await dlg.getByLabel(/Maximum purchase limit/).fill('10000')
  await dlg.getByRole('button', { name: /Add detailed past orders and payments/ }).click()
  await dlg.getByRole('button', { name: '+ Add order' }).click()
  await dlg.getByLabel('Order 1 product 1').fill('Denim')
  await dlg.getByLabel('Order 1 quantity 1').fill('20')
  await dlg.getByLabel('Order 1 rate 1').fill('1000')
  await expect(dlg.getByTestId('opening-summary')).toHaveAttribute('data-limit-status', 'exceeded')
  await expect(dlg.getByTestId('opening-summary')).toContainText('over their limit by')
  // validation: payment without amount
  await dlg.getByRole('button', { name: '+ Add payment' }).click()
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(dlg.getByText('Each payment needs an amount above 0')).toBeVisible()
})

test('fast-track: new customer with an old balance, then normal orders and payments', async ({ page }) => {
  const day = (offset: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  const dlg = page.getByRole('dialog', { name: 'New customer' })
  await dlg.getByLabel('Customer / business name').fill('Old Balance Traders')
  await dlg.getByLabel(/Maximum purchase limit/).fill('200000')
  await dlg.getByLabel('Grace period (days)').fill('30')
  // detailed sections are tucked away by default
  await expect(dlg.getByRole('button', { name: '+ Add order' })).toHaveCount(0)

  await dlg.getByRole('radio', { name: 'Customer owes me' }).click()
  await dlg.getByLabel(/Amount they owe/).fill('75000')
  await dlg.getByLabel('Balance as of').fill(day(-45))
  await expect(dlg.getByLabel('Old balance due')).toHaveValue(day(-15)) // as-of + 30-day grace
  await expect(dlg.getByTestId('opening-summary')).toContainText('75,000')
  await shot(page, '28-new-customer-old-balance.png')
  await dlg.getByRole('button', { name: 'Create customer' }).click()

  // the old balance is past its grace period → red, labelled as opening balance
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Old Balance Traders')
  await expect(page.getByTestId('grace-alert')).toContainText('75,000')
  await expect(page.locator('tbody').getByTestId('opening-tag')).toHaveCount(1)

  // afterwards: a normal new order…
  await page.getByRole('button', { name: '+ New order' }).first().click()
  const od = page.getByRole('dialog', { name: 'New order' })
  await od.getByLabel('Product 1').fill('Cotton poplin')
  await od.getByLabel('Quantity 1').fill('50')
  await od.getByLabel('Rate 1').fill('600')
  await od.getByRole('button', { name: /Create order|Save anyway/ }).click()
  await expect(od).toBeHidden()

  // …and a payment, which goes to the old balance first (oldest due)
  await page.getByRole('button', { name: 'Record payment' }).first().click()
  const pd = page.getByRole('dialog', { name: 'Record payment' })
  await pd.getByLabel(/Amount received/).fill('80000')
  const obRow = pd.getByTestId('allocation-table').locator('tr').filter({ hasText: 'OB-' })
  await expect(obRow.getByRole('spinbutton')).toHaveValue('75000')
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd).toBeHidden()
  await expect(page.getByTestId('grace-alert')).toHaveCount(0)
  await page.getByRole('tab', { name: /Statement/ }).click()
  await expect(page.locator('tbody')).toContainText('Opening balance')
  await shot(page, '29-old-balance-statement.png')

  // credit variant: advance is used up by the next order
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  await dlg.getByLabel('Customer / business name').fill('Credit Customer')
  await dlg.getByRole('radio', { name: 'Customer has credit' }).click()
  await dlg.getByLabel(/Credit amount/).fill('5000')
  await expect(dlg.getByTestId('opening-summary')).toContainText('Advance')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Credit Customer')
  await page.getByRole('button', { name: '+ New order' }).first().click()
  await od.getByLabel('Product 1').fill('Denim')
  await od.getByLabel('Quantity 1').fill('8')
  await od.getByLabel('Rate 1').fill('1000')
  await od.getByRole('button', { name: 'Create order' }).click()
  await expect(od).toBeHidden()
  // 8,000 order − 5,000 credit = 3,000 left
  await expect(page.locator('tbody tr').filter({ hasText: 'ORD-' })).toContainText('3,000')

  // validation
  await go(page, '/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  await dlg.getByLabel('Customer / business name').fill('Missing Amount')
  await dlg.getByRole('radio', { name: 'Customer owes me' }).click()
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(dlg.getByText('Enter the old balance amount')).toBeVisible()
})

test('settings: backup, import with preview, and clear-all needs typing DELETE', async ({ page }) => {
  await go(page, '/settings')
  // download a backup
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()])
  const file = await download.path()
  const fs = await import('node:fs')
  const backup = JSON.parse(fs.readFileSync(file!, 'utf8'))
  expect(backup.app).toBe('VFashion')
  expect(backup.customers).toHaveLength(10)

  // clear all: confirm button stays disabled until DELETE is typed
  await page.getByRole('button', { name: 'Clear all data' }).click()
  const dlg = page.getByRole('dialog', { name: 'Delete all data?' })
  await expect(dlg).toContainText('10 customers')
  await expect(dlg.getByRole('button', { name: 'Download backup first' })).toBeVisible()
  const confirm = dlg.getByTestId('confirm-action')
  await expect(confirm).toBeDisabled()
  await dlg.getByLabel('Type DELETE to confirm').fill('delete')
  await expect(confirm).toBeEnabled()
  await shot(page, '30-clear-all-confirm.png')
  await confirm.click()
  await expect(page.getByRole('status').filter({ hasText: 'All data cleared.' })).toBeVisible()
  await go(page, '/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(0)

  // import the backup: preview first, then replace
  await go(page, '/settings')
  await page.getByTestId('import-file').setInputFiles(file!)
  const prev = page.getByRole('dialog', { name: 'Restore this backup?' })
  await expect(prev.getByTestId('import-preview')).toContainText('Customers')
  await expect(prev.getByTestId('import-preview')).toContainText('10')
  await shot(page, '31-import-backup-preview.png')
  await prev.getByTestId('confirm-import').click()
  await expect(page.getByRole('status').filter({ hasText: 'Restored 10 customers' })).toBeVisible()
  await go(page, '/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(10)

  // a wrong file is rejected without changing anything
  await go(page, '/settings')
  await page.getByTestId('import-file').setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') })
  await expect(page.getByRole('alert').filter({ hasText: 'not a VFashion backup' })).toBeVisible()

  // cancelling a delete keeps the record
  await go(page, '/payments')
  const before = await page.locator('tbody tr').count()
  await page.locator('tbody tr').first().getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(before)
})

test('large amounts are shortened (1.92M) on summary cards, exact in tables', async ({ page }) => {
  await expect(page.getByTestId('stat-value').first()).toContainText('1.92M')
  await expect(page.getByTestId('stat-value').first().locator('[data-full]')).toHaveAttribute('data-full', /1,922,100\.00/)
  await go(page, '/customers')
  await expect(page.getByTestId('customer-row').filter({ hasText: 'Cotton Craft Ltd' })).toContainText('1,009,000.00')
})
