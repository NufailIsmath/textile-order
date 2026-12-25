import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { FakeSupabase } from './fake-supabase'

const SHOTS = path.resolve(process.cwd(), 'screenshots')
test.use({ deviceScaleFactor: 2 })

const OWNER = { email: 'owner@example.com', password: 'owner-pass' }
const STAFF = { email: 'staff@example.com', password: 'staff-pass' }
const STRANGER = { email: 'stranger@example.com', password: 'stranger-pass' }
const OWNER2 = { email: 'second.owner@example.com', password: 'owner2-pass' }

let fake: FakeSupabase

test.beforeEach(async ({ page }) => {
  fake = new FakeSupabase({ users: [OWNER, STAFF, STRANGER, OWNER2], members: [{ email: OWNER.email, role: 'owner' }] })
  await fake.install(page)
})

async function signIn(page: Page, u: { email: string; password: string }) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.getByLabel('Email').fill(u.email)
  await page.getByLabel('Password').fill(u.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const saved = (page: Page) => expect(page.getByTestId('sync-status').first()).toHaveText('Saved to cloud', { timeout: 10_000 })

test('owner signs in, loads demo data, creates records — all saved to the cloud database', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, '10-cloud-sign-in.png') })

  // wrong password
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill('nope-nope')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password.')

  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Welcome! Add your first customer')).toBeVisible()
  await expect(page.getByTestId('account-box').first()).toContainText(OWNER.email)
  await expect(page.getByTestId('account-box').first()).toContainText('owner')

  // load demo data → written to the database
  await page.goto('/#/settings')
  await expect(page.getByTestId('connection-status')).toContainText('Cloud — shared database with sign-in')
  await expect(page.getByTestId('connection-status')).toContainText('fake-supabase.test')
  await page.getByRole('button', { name: 'Load demo data' }).click()
  await page.getByTestId('confirm-action').click()
  await saved(page)
  expect(fake.tables.customers).toHaveLength(10)
  expect(fake.tables.orders.length).toBeGreaterThan(20)
  expect(fake.tables.payments.length).toBeGreaterThan(10)
  expect(fake.tables.customers[0]).toHaveProperty('credit_limit')

  // create a customer through the UI
  await page.goto('/#/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Customer / business name').fill('Cloud Fabrics')
  await dlg.getByLabel(/Maximum purchase limit/).fill('50000')
  await dlg.getByLabel('Grace period (days)').fill('10')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cloud Fabrics')
  await saved(page)
  const row = fake.tables.customers.find((c) => c.name === 'Cloud Fabrics')
  expect(row).toMatchObject({ credit_limit: 50000, grace_period_days: 10 })

  // record a payment for a demo customer → breakdown stored as jsonb
  await page.goto('/#/payments')
  await page.getByRole('button', { name: 'Record payment' }).click()
  const pd = page.getByRole('dialog')
  await pd.getByLabel('Customer').selectOption({ label: 'Royal Weave Boutique' })
  await pd.getByLabel(/Amount received/).fill('10000')
  await pd.getByRole('button', { name: 'Record payment' }).click()
  await expect(pd).toBeHidden()
  await saved(page)
  const pay = fake.tables.payments.find((p) => p.amount === 10000)
  expect(pay).toBeTruthy()
  expect((pay!.allocations as { amount: number }[]).reduce((s, a) => s + a.amount, 0)).toBe(10000)

  // team: owner adds a staff member
  await page.goto('/#/settings')
  await page.getByLabel('Email address').fill(STAFF.email)
  await page.getByRole('button', { name: 'Add to team' }).click()
  await expect(page.getByRole('cell', { name: STAFF.email })).toBeVisible()
  expect(fake.tables.members.map((m) => m.email)).toContain(STAFF.email)
  await page.screenshot({ path: path.join(SHOTS, '11-cloud-team-settings.png'), fullPage: true })

  // reload: session persists and data comes back from the database
  await page.reload()
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(11)
  await page.screenshot({ path: path.join(SHOTS, '12-cloud-customers.png'), fullPage: true })

  // sign out
  await page.getByRole('button', { name: 'Sign out' }).first().click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('changes made on another device appear; failed saves are reported and rolled back', async ({ page }) => {
  await signIn(page, OWNER)
  await expect(page.getByText('Welcome! Add your first customer')).toBeVisible()

  // another device inserts a customer directly in the database
  fake.tables.customers.push({
    id: '11111111-1111-4111-8111-111111111111', name: 'Added Elsewhere', contact_person: '', phone: '', email: '', address: '',
    credit_limit: 1000, grace_period_days: 7, notes: '', created_at: '2026-11-01', managed_by: OWNER.email,
  })
  // the app refreshes when the tab becomes visible again (and on realtime events)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row').filter({ hasText: 'Added Elsewhere' })).toBeVisible()

  // simulate a server error on the next customer save
  fake.failNext.customers = 1
  await page.getByRole('button', { name: '+ New customer' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Customer / business name').fill('Will Fail Ltd')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Could not save your last change' })).toBeVisible()
  await expect(page.getByTestId('sync-status').first()).toHaveText('Not saved')
  // after reload from the cloud the unsaved record is gone
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row').filter({ hasText: 'Will Fail Ltd' })).toHaveCount(0)
  expect(fake.tables.customers.find((c) => c.name === 'Will Fail Ltd')).toBeUndefined()
})

test('people not on the team are blocked; staff cannot wipe data', async ({ page }) => {
  await signIn(page, STRANGER)
  await expect(page.getByRole('heading', { name: 'No access yet' })).toBeVisible()
  await expect(page.getByText(STRANGER.email)).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, '13-cloud-no-access.png') })
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()

  fake.tables.members.push({ email: STAFF.email, role: 'staff' })
  await signIn(page, STAFF)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.goto('/#/settings')
  await expect(page.getByText('Only the owner can restore, load demo data or clear data.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Clear all data' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add to team' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: OWNER.email })).toBeVisible()
})

test('owner can upload data saved in this browser before switching to the cloud', async ({ page }) => {
  // pretend this browser was used in local mode before
  await page.goto('/')
  await page.evaluate(() => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    localStorage.setItem(
      'textile-ledger:v1',
      JSON.stringify({
        customers: [{ id, name: 'Old Local Customer', contactPerson: '', phone: '', email: '', address: '', creditLimit: 5000, gracePeriodDays: 15, notes: '', createdAt: '2026-10-01' }],
        orders: [], payments: [], settings: { businessName: 'My Shop', currency: 'LKR', limitBasis: 'outstanding', warningThreshold: 80 },
      }),
    )
  })
  await signIn(page, OWNER)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.goto('/#/settings')
  await expect(page.getByTestId('upload-local')).toContainText('1 customers')
  await page.getByRole('button', { name: 'Upload browser data to cloud' }).click()
  await page.getByTestId('confirm-action').click()
  await saved(page)
  expect(fake.tables.customers.map((c) => c.name)).toEqual(['Old Local Customer'])
  expect(fake.tables.settings[0]).toMatchObject({ data: { businessName: 'My Shop' } })
})

test('expired or used email link shows a helpful message and a clean address', async ({ page }) => {
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('expired or was already used')
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/')
  // and they can still sign in normally
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test('each owner sees their own customers first and can switch to all', async ({ page }) => {
  fake.tables.members.push({ email: OWNER2.email, role: 'owner' })

  // Owner A loads demo data → all 10 demo customers are managed by A
  await signIn(page, OWNER)
  await expect(page.getByText('Welcome! Add your first customer')).toBeVisible()
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Load demo data' }).click()
  await page.getByTestId('confirm-action').click()
  await saved(page)
  expect(fake.tables.customers.every((c) => c.managed_by === OWNER.email)).toBe(true)
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(10)
  await expect(page.getByTestId('scope-switch').first()).toHaveValue('mine')

  // A hands one customer over to owner B from the customer page
  await page.getByTestId('customer-row').filter({ hasText: 'Urban Threads' }).click()
  await page.getByTestId('managed-by-select').selectOption(OWNER2.email)
  await saved(page)
  expect(fake.tables.customers.find((c) => c.name === 'Urban Threads')!.managed_by).toBe(OWNER2.email)
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(9)
  await page.getByRole('button', { name: 'Sign out' }).first().click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()

  // Owner B: starts on "My customers" → only Urban Threads, and only its orders/payments
  await signIn(page, OWNER2)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row')).toHaveCount(1)
  await expect(page.getByTestId('customer-row')).toContainText('Urban Threads')
  await page.goto('/#/orders')
  await expect(page.locator('tbody tr')).toHaveCount(2) // Urban Threads has 2 orders
  await page.screenshot({ path: path.join(SHOTS, '24-cloud-my-customers.png'), fullPage: true })

  // B creates a customer → automatically managed by B
  await page.goto('/#/customers')
  await page.getByRole('button', { name: '+ New customer' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Managed by')).toHaveValue(OWNER2.email)
  await dlg.getByLabel('Customer / business name').fill('B Fabrics')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await saved(page)
  expect(fake.tables.customers.find((c) => c.name === 'B Fabrics')!.managed_by).toBe(OWNER2.email)

  // switch to All → sees everyone, with "managed by" chips
  await page.goto('/#/customers')
  await page.getByTestId('scope-switch').first().selectOption('all')
  await expect(page.getByTestId('customer-row')).toHaveCount(11)
  await expect(page.getByTestId('customer-row').filter({ hasText: 'Silk Route Garments' }).getByTestId('managed-by')).toHaveText('owner')
  // or look at A's customers only
  await page.getByTestId('scope-switch').first().selectOption(`member:${OWNER.email}`)
  await expect(page.getByTestId('customer-row')).toHaveCount(9)
  await page.screenshot({ path: path.join(SHOTS, '25-cloud-scope-switch.png'), fullPage: true })
})

test('unassigned customers can be claimed', async ({ page }) => {
  fake.tables.customers.push(
    { id: '22222222-2222-4222-8222-222222222222', name: 'Old Customer One', contact_person: '', phone: '', email: '', address: '', credit_limit: 1000, grace_period_days: 7, notes: '', created_at: '2026-10-01', managed_by: null },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Old Customer Two', contact_person: '', phone: '', email: '', address: '', credit_limit: 1000, grace_period_days: 7, notes: '', created_at: '2026-10-01' },
  )
  await signIn(page, OWNER)
  await expect(page.getByText('No customers are assigned to you yet')).toBeVisible()
  await page.goto('/#/customers')
  await expect(page.getByTestId('unassigned-banner')).toContainText('2 customers are not assigned')
  await page.getByRole('button', { name: 'Assign all to me' }).click()
  await page.getByTestId('confirm-action').click()
  await saved(page)
  await expect(page.getByTestId('customer-row')).toHaveCount(2)
  await expect(page.getByTestId('unassigned-banner')).toHaveCount(0)
  expect(fake.tables.customers.every((c) => c.managed_by === OWNER.email)).toBe(true)
})

test('creating a customer with orders and payments saves them in order to the cloud', async ({ page }) => {
  await signIn(page, OWNER)
  await expect(page.getByText('Welcome! Add your first customer')).toBeVisible()
  await page.goto('/#/customers')
  await page.getByRole('button', { name: '+ New customer' }).first().click()
  const dlg = page.getByRole('dialog', { name: 'New customer' })
  await dlg.getByLabel('Customer / business name').fill('Cloud History Co')
  await dlg.getByRole('radio', { name: 'Customer owes me' }).click()
  await dlg.getByLabel(/Amount they owe/).fill('2500')
  await dlg.getByRole('button', { name: /Add detailed past orders and payments/ }).click()
  await dlg.getByRole('button', { name: '+ Add order' }).click()
  await dlg.getByLabel('Order 1 product 1').fill('Cotton')
  await dlg.getByLabel('Order 1 quantity 1').fill('10')
  await dlg.getByLabel('Order 1 rate 1').fill('1000')
  await dlg.getByRole('button', { name: '+ Add payment' }).click()
  await dlg.getByTestId('draft-payment').getByLabel(/Amount/).fill('4000')
  await dlg.getByRole('button', { name: 'Create customer' }).click()
  await saved(page)
  await expect(page.getByRole('alert').filter({ hasText: 'Could not save' })).toHaveCount(0)
  const cust = fake.tables.customers.find((c) => c.name === 'Cloud History Co')!
  expect(cust.managed_by).toBe(OWNER.email)
  const ord = fake.tables.orders.filter((o) => o.customer_id === cust.id)
  expect(ord).toHaveLength(2)
  const ob = ord.find((o) => String(o.order_no).startsWith('OB-'))!
  const normal = ord.find((o) => !String(o.order_no).startsWith('OB-'))!
  const pay = fake.tables.payments.filter((p) => p.customer_id === cust.id)
  expect(pay).toHaveLength(1)
  // both dated today: the old balance (due soonest) is paid first, the rest goes to the order
  expect(pay[0].allocations).toEqual([{ orderId: ob.id, amount: 2500 }, { orderId: normal.id, amount: 1500 }])
})

test('more than 1,000 orders all load, so balances are right', async ({ page }) => {
  const id = '99999999-9999-4999-8999-999999999999'
  fake.tables.customers.push({ id, name: 'High Volume', contact_person: '', phone: '', email: '', address: '', credit_limit: 9000000, grace_period_days: 30, notes: '', created_at: '2026-01-01', managed_by: OWNER.email })
  for (let i = 0; i < 2300; i++)
    fake.tables.orders.push({ id: `99999999-9999-4999-8999-${String(i).padStart(12, '0')}`, order_no: `ORD-${i}`, customer_id: id, date: '2026-12-01', due_date: '2099-01-01', items: [{ id: 'x', product: 'Cotton', quantity: 1, unit: 'm', rate: 100 }], notes: '' })
  await signIn(page, OWNER)
  await page.goto('/#/customers')
  await expect(page.getByTestId('customer-row').filter({ hasText: 'High Volume' })).toContainText('230,000.00')
})

test('a slow background refresh never hides a record that was just saved', async ({ page }) => {
  await signIn(page, OWNER)
  await expect(page.getByTestId('account-box').first()).toBeVisible()
  await page.goto('/#/customers')
  await expect(page.getByRole('button', { name: '+ New customer' }).first()).toBeVisible() // first load finished

  // a refresh starts and its answer is slow
  let release = () => {}
  fake.holdReads.customers = new Promise<void>((r) => (release = r))
  const asked = page.waitForRequest((r) => r.method() === 'GET' && r.url().includes('/rest/v1/customers'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await asked

  // meanwhile a customer is added and saved
  await page.getByRole('button', { name: '+ New customer' }).first().click()
  await page.getByRole('dialog').getByLabel('Customer / business name').fill('Just Saved')
  await page.getByRole('dialog').getByRole('button', { name: 'Create customer' }).click()
  await expect.poll(() => fake.tables.customers.some((c) => c.name === 'Just Saved')).toBe(true)
  await saved(page)
  await page.goto('/#/customers')
  const row = page.getByTestId('customer-row').filter({ hasText: 'Just Saved' })
  await expect(row).toBeVisible()

  // the old answer arrives: the row must stay the whole time
  await page.evaluate(() => {
    const w = window as unknown as { vanished: boolean }
    w.vanished = false
    new MutationObserver(() => {
      if (!document.querySelector('main')?.textContent?.includes('Just Saved')) w.vanished = true
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  fake.holdReads.customers = undefined
  release()
  await page.waitForTimeout(1500)
  await expect(row).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { vanished: boolean }).vanished)).toBe(false)
})

test('refreshes that overlap still update the screen (slow connection, busy team)', async ({ page }) => {
  await signIn(page, OWNER)
  await expect(page.getByTestId('account-box').first()).toBeVisible()
  await page.goto('/#/customers')
  await expect(page.getByRole('button', { name: '+ New customer' }).first()).toBeVisible()
  const refresh = async () => {
    const before = fake.held
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => fake.held).toBe(before + 1)
  }
  // someone else adds a customer; the first refresh is slow and a second one starts before it answers
  let first = () => {}
  let second = () => {}
  fake.holdReads.customers = new Promise<void>((r) => (first = r))
  fake.tables.customers.push({ id: 'abababab-abab-4bab-8bab-abababababab', name: 'From Another Device', contact_person: '', phone: '', email: '', address: '', credit_limit: 1000, grace_period_days: 30, notes: '', created_at: '2026-11-01', managed_by: OWNER.email })
  await refresh()
  fake.holdReads.customers = new Promise<void>((r) => (second = r))
  await refresh()
  first()
  // later pages of the first refresh must not wait for the second
  fake.holdReads.customers = undefined
  await expect(page.getByTestId('customer-row').filter({ hasText: 'From Another Device' })).toBeVisible()
  second()
})
