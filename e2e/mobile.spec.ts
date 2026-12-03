import { devices, expect, test } from '@playwright/test'
import path from 'node:path'

const SHOTS = path.resolve(process.cwd(), 'screenshots')
const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13']
void _ignored
test.use({ ...iPhone })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('no page is wider than the phone screen; inputs do not trigger iOS zoom', async ({ page }) => {
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('textile-ledger:v1')!).customers.map((c: { id: string }) => c.id))
  for (const h of ['/', '/customers', '/orders', '/payments', '/reports', '/settings', `/customers/${ids[0]}`, `/customers/${ids[3]}`]) {
    await page.goto(`/#${h}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const [sw, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    expect(sw, `page ${h} overflows`).toBeLessThanOrEqual(vw)
  }
  for (const tab of ['Aging', 'Grace period exceeded', 'Collections']) {
    await page.goto('/#/reports')
    await page.getByRole('tab', { name: new RegExp(tab) }).tap()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  await page.goto('/#/orders')
  const fontSize = await page.getByLabel('Search orders').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(fontSize).toBeGreaterThanOrEqual(16)
})

test('phone workflow: customer cards, tabs, quick add, record a payment', async ({ page }) => {
  await page.screenshot({ path: path.join(SHOTS, '18-mobile-dashboard.png'), fullPage: true })

  // customers as cards, tap one
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: /Customers/ }).tap()
  await page.getByTestId('customer-card').filter({ hasText: 'Blue Loom Fashions' }).tap()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Blue Loom Fashions')
  await expect(page.getByTestId('order-card').first()).toBeVisible()
  await page.getByTestId('order-card').first().getByRole('button', { name: 'Details' }).tap()
  await expect(page.getByText('Payment breakdown').first()).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, '19-mobile-customer.png'), fullPage: true })

  // tabs are tappable (regression: page used to be wider than the screen)
  await page.getByRole('tab', { name: /Payments/ }).tap()
  await expect(page.getByTestId('payment-card').first()).toBeVisible()
  await page.getByRole('tab', { name: /Statement/ }).tap()
  await expect(page.getByText('balance').first()).toBeVisible()

  // quick add → record payment
  await page.getByRole('button', { name: 'Quick add' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Quick add' })
  await expect(sheet).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, '20-mobile-quick-add.png') })
  await sheet.getByRole('button', { name: /Record payment/ }).tap()
  const pd = page.getByRole('dialog', { name: 'Record payment' })
  await pd.getByLabel('Customer').selectOption({ label: 'Blue Loom Fashions' })
  await pd.getByLabel(/Amount received/).fill('95600')
  await page.screenshot({ path: path.join(SHOTS, '21-mobile-payment-form.png') })
  await pd.getByRole('button', { name: 'Record payment' }).tap()
  await expect(pd).toBeHidden()
  await expect(page.getByTestId('grace-alert')).toHaveCount(0)

  // orders as cards
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: /Orders/ }).tap()
  await expect(page.getByTestId('order-card').first()).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, '22-mobile-orders.png'), fullPage: true })

  // reports as cards
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: /Reports/ }).tap()
  await expect(page.locator('[data-testid="report-card"][data-limit-status="exceeded"]')).toHaveCount(2)
  await page.screenshot({ path: path.join(SHOTS, '23-mobile-reports.png'), fullPage: true })
})

test('large amounts stay inside the summary cards on a small phone', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, baseURL })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.evaluate(() => {
    const k = 'textile-ledger:v1'
    const d = JSON.parse(localStorage.getItem(k)!)
    d.customers.forEach((c: { creditLimit: number }) => (c.creditLimit *= 37))
    d.orders.forEach((o: { items: { rate: number }[] }) => o.items.forEach((i) => (i.rate *= 37)))
    d.payments.forEach((p: { amount: number; allocations: { amount: number }[] }) => {
      p.amount *= 37
      p.allocations.forEach((a) => (a.amount *= 37))
    })
    localStorage.setItem(k, JSON.stringify(d))
  })
  await page.reload()
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('textile-ledger:v1')!).customers.map((c: { id: string }) => c.id))
  for (const h of ['/', '/reports', `/customers/${ids[0]}`]) {
    await page.goto(`/#${h}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const overflowing = await page.getByTestId('stat-value').evaluateAll((els) =>
      els.filter((el) => {
        const card = el.closest('.rounded-xl')!.getBoundingClientRect()
        const r = document.createRange()
        r.selectNodeContents(el)
        const t = r.getBoundingClientRect()
        return t.right > card.right + 0.5
      }).map((el) => el.textContent),
    )
    expect(overflowing, `on ${h}`).toEqual([])
  }
  await ctx.close()
})
