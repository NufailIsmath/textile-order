import { describe, expect, it } from 'vitest'
import {
  agingFor,
  allocatedTotal,
  allocateHistory,
  autoAllocate,
  ledger,
  limitStatusFor,
  orderTotal,
  orderView,
  projectedUsage,
  round2,
  summarizeCustomer,
  unallocated,
} from './calc'
import { addDays, diffDays } from './dates'
import { buildSeed, DEFAULT_SETTINGS } from './seed'
import type { Customer, Order, Payment, Settings } from './types'

const AS_OF = '2026-03-15'
const S: Settings = { ...DEFAULT_SETTINGS } // outstanding basis, 80% warning
const PURCHASES: Settings = { ...DEFAULT_SETTINGS, limitBasis: 'purchases' }

function cust(p: Partial<Customer> = {}): Customer {
  return {
    id: 'c1',
    name: 'Test Co',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    creditLimit: 100_000,
    gracePeriodDays: 30,
    notes: '',
    createdAt: '2026-01-01',
    ...p,
  }
}

let seq = 0
function order(p: Partial<Order> & { total?: number } = {}): Order {
  const { total, ...rest } = p
  const id = rest.id ?? `o${++seq}`
  const date = rest.date ?? '2026-03-01'
  return {
    id,
    orderNo: `ORD-${id}`,
    customerId: 'c1',
    date,
    dueDate: addDays(date, 30),
    items: [{ id: `${id}-i`, product: 'Cotton', quantity: 1, unit: 'm', rate: total ?? 1000 }],
    notes: '',
    ...rest,
  }
}

function payment(p: Partial<Payment> = {}): Payment {
  return {
    id: `p${++seq}`,
    customerId: 'c1',
    date: '2026-03-10',
    amount: 0,
    method: 'Cash',
    reference: '',
    notes: '',
    allocations: [],
    ...p,
  }
}

describe('dates', () => {
  it('addDays crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-12-15', 30)).toBe('2027-01-14')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-05-10', 0)).toBe('2026-05-10')
  })

  it('addDays is not affected by DST transitions', () => {
    // US/EU DST changes happen in March / October / November
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09')
    expect(addDays('2026-10-24', 7)).toBe('2026-10-31')
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02')
  })

  it('diffDays returns b - a in whole days across boundaries', () => {
    expect(diffDays('2026-01-31', '2026-02-01')).toBe(1)
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1)
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(-1)
    expect(diffDays('2026-01-01', '2027-01-01')).toBe(365)
    expect(diffDays('2028-01-01', '2029-01-01')).toBe(366)
    expect(diffDays('2026-02-01', '2026-03-01')).toBe(28)
    expect(diffDays('2026-03-15', '2026-03-15')).toBe(0)
  })

  it('addDays and diffDays are inverse', () => {
    for (const n of [-400, -45, -1, 0, 1, 14, 30, 59, 365, 1000]) {
      expect(diffDays('2026-12-20', addDays('2026-12-20', n))).toBe(n)
    }
  })
})

describe('orderTotal', () => {
  it('sums quantity x rate across items, rounded to 2 decimals', () => {
    const o = order({
      items: [
        { id: 'a', product: 'Silk', quantity: 80, unit: 'm', rate: 2400 },
        { id: 'b', product: 'Cotton', quantity: 150, unit: 'm', rate: 650 },
      ],
    })
    expect(orderTotal(o)).toBe(289_500)
  })

  it('handles fractional quantities without float noise', () => {
    const o = order({
      items: [
        { id: 'a', product: 'Linen', quantity: 0.1, unit: 'm', rate: 0.2 },
        { id: 'b', product: 'Linen', quantity: 12.5, unit: 'm', rate: 33.33 },
      ],
    })
    expect(orderTotal(o)).toBe(416.65)
  })

  it('is 0 for no items', () => {
    expect(orderTotal(order({ items: [] }))).toBe(0)
  })
})

describe('allocatedTotal / unallocated', () => {
  it('computes allocated sum and remainder', () => {
    const p = payment({ amount: 1000, allocations: [{ orderId: 'x', amount: 300.1 }, { orderId: 'y', amount: 200.2 }] })
    expect(allocatedTotal(p)).toBe(500.3)
    expect(unallocated(p)).toBe(499.7)
  })
})

describe('orderView', () => {
  const o = order({ id: 'ov', date: '2026-03-01', dueDate: '2026-03-31', total: 10_000 })

  it('In grace when unpaid and before due date', () => {
    const v = orderView(o, [], AS_OF)
    expect(v.status).toBe('In grace')
    expect(v.total).toBe(10_000)
    expect(v.paid).toBe(0)
    expect(v.balance).toBe(10_000)
    expect(v.daysToDue).toBe(16)
  })

  it('still In grace on the due date itself (daysToDue 0)', () => {
    const v = orderView(o, [], '2026-03-31')
    expect(v.daysToDue).toBe(0)
    expect(v.status).toBe('In grace')
  })

  it('Overdue the day after due date, with negative daysToDue', () => {
    const v = orderView(o, [], '2026-04-01')
    expect(v.daysToDue).toBe(-1)
    expect(v.status).toBe('Overdue')
  })

  it('Partially paid when some payment is allocated and still in grace', () => {
    const p = payment({ amount: 4000, allocations: [{ orderId: 'ov', amount: 4000 }] })
    const v = orderView(o, [p], AS_OF)
    expect(v.status).toBe('Partially paid')
    expect(v.paid).toBe(4000)
    expect(v.balance).toBe(6000)
  })

  it('Overdue takes precedence over partially paid', () => {
    const p = payment({ amount: 4000, allocations: [{ orderId: 'ov', amount: 4000 }] })
    expect(orderView(o, [p], '2026-04-10').status).toBe('Overdue')
  })

  it('Paid when fully allocated (even across several payments, and when overdue date passed)', () => {
    const p1 = payment({ amount: 6000, allocations: [{ orderId: 'ov', amount: 6000 }] })
    const p2 = payment({ amount: 9000, allocations: [{ orderId: 'ov', amount: 4000 }, { orderId: 'other', amount: 5000 }] })
    const v = orderView(o, [p1, p2], '2026-05-01')
    expect(v.status).toBe('Paid')
    expect(v.paid).toBe(10_000)
    expect(v.balance).toBe(0)
  })

  it('ignores allocations to other orders and never goes below zero balance', () => {
    const p = payment({ amount: 20_000, allocations: [{ orderId: 'ov', amount: 12_000 }, { orderId: 'zz', amount: 8000 }] })
    const v = orderView(o, [p], AS_OF)
    expect(v.paid).toBe(12_000)
    expect(v.balance).toBe(0)
    expect(v.status).toBe('Paid')
  })
})

describe('limitStatusFor', () => {
  it('exactly 100% is exceeded', () => {
    expect(limitStatusFor(100_000, 100_000, 80)).toBe('exceeded')
  })
  it('just below 100% is warning', () => {
    expect(limitStatusFor(99_999.99, 100_000, 80)).toBe('warning')
  })
  it('warning starts exactly at the threshold', () => {
    expect(limitStatusFor(80_000, 100_000, 80)).toBe('warning')
    expect(limitStatusFor(79_999, 100_000, 80)).toBe('ok')
    expect(limitStatusFor(50_000, 100_000, 50)).toBe('warning')
  })
  it('zero limit: any positive value is exceeded, zero is ok', () => {
    expect(limitStatusFor(1, 0, 80)).toBe('exceeded')
    expect(limitStatusFor(0, 0, 80)).toBe('ok')
  })
})

describe('summarizeCustomer', () => {
  it('computes purchases, paid, outstanding, overdue and last payment', () => {
    const c = cust({ creditLimit: 100_000 })
    const o1 = order({ id: 'a', date: '2026-01-01', dueDate: '2026-01-31', total: 30_000 }) // overdue by 43 days
    const o2 = order({ id: 'b', date: '2026-02-01', dueDate: '2026-03-03', total: 20_000 }) // overdue by 12 days
    const o3 = order({ id: 'c', date: '2026-03-10', dueDate: '2026-04-09', total: 25_000 }) // in grace
    const other = order({ id: 'x', customerId: 'c2', total: 999_999 })
    const p1 = payment({ date: '2026-02-10', amount: 10_000, allocations: [{ orderId: 'a', amount: 10_000 }] })
    const p2 = payment({ date: '2026-03-12', amount: 5000, allocations: [{ orderId: 'b', amount: 5000 }] })
    const pOther = payment({ customerId: 'c2', date: '2026-03-14', amount: 1, allocations: [] })
    const s = summarizeCustomer(c, { orders: [o1, o2, o3, other], payments: [p1, p2, pOther] }, S, AS_OF)

    expect(s.orders.map((o) => o.order.id)).toEqual(['c', 'b', 'a']) // newest first
    expect(s.totalPurchases).toBe(75_000)
    expect(s.totalPaid).toBe(15_000)
    expect(s.outstanding).toBe(60_000)
    expect(s.overdueOrders).toBe(2)
    expect(s.overdueAmount).toBe(20_000 + 15_000)
    expect(s.oldestOverdueDays).toBe(43)
    expect(s.limitValue).toBe(60_000)
    expect(s.usagePct).toBeCloseTo(60)
    expect(s.limitStatus).toBe('ok')
    expect(s.availableCredit).toBe(40_000)
    expect(s.lastPaymentDate).toBe('2026-03-12')
    expect(s.payments.map((p) => p.date)).toEqual(['2026-03-12', '2026-02-10'])
  })

  it('outstanding exactly at the limit => exceeded (red)', () => {
    const c = cust({ creditLimit: 50_000 })
    const s = summarizeCustomer(c, { orders: [order({ total: 50_000 })], payments: [] }, S, AS_OF)
    expect(s.usagePct).toBe(100)
    expect(s.limitStatus).toBe('exceeded')
    expect(s.availableCredit).toBe(0)
  })

  it('warning threshold from settings', () => {
    const c = cust({ creditLimit: 100_000 })
    const data = { orders: [order({ total: 85_000 })], payments: [] }
    expect(summarizeCustomer(c, data, S, AS_OF).limitStatus).toBe('warning')
    expect(summarizeCustomer(c, data, { ...S, warningThreshold: 90 }, AS_OF).limitStatus).toBe('ok')
  })

  it('advance payment: negative outstanding, limit value clamps to 0', () => {
    const c = cust({ creditLimit: 10_000 })
    const s = summarizeCustomer(c, { orders: [order({ total: 4000 })], payments: [payment({ amount: 6000, allocations: [] })] }, S, AS_OF)
    expect(s.outstanding).toBe(-2000)
    expect(s.limitValue).toBe(0)
    expect(s.usagePct).toBe(0)
    expect(s.limitStatus).toBe('ok')
    expect(s.availableCredit).toBe(10_000)
  })

  it('purchases basis compares total purchases regardless of payments', () => {
    const c = cust({ creditLimit: 100_000 })
    const o = order({ id: 'pp', total: 120_000 })
    const data = { orders: [o], payments: [payment({ amount: 100_000, allocations: [{ orderId: 'pp', amount: 100_000 }] })] }
    const outstanding = summarizeCustomer(c, data, S, AS_OF)
    expect(outstanding.limitValue).toBe(20_000)
    expect(outstanding.limitStatus).toBe('ok')
    const purchases = summarizeCustomer(c, data, PURCHASES, AS_OF)
    expect(purchases.limitValue).toBe(120_000)
    expect(purchases.usagePct).toBeCloseTo(120)
    expect(purchases.limitStatus).toBe('exceeded')
    expect(purchases.availableCredit).toBe(-20_000)
  })

  it('zero limit: exceeded with any balance, ok with none', () => {
    const c = cust({ creditLimit: 0 })
    const withOrder = summarizeCustomer(c, { orders: [order({ total: 1 })], payments: [] }, S, AS_OF)
    expect(withOrder.limitStatus).toBe('exceeded')
    expect(withOrder.usagePct).toBe(Infinity)
    const empty = summarizeCustomer(c, { orders: [], payments: [] }, S, AS_OF)
    expect(empty.limitStatus).toBe('ok')
    expect(empty.usagePct).toBe(0)
    expect(empty.lastPaymentDate).toBeNull()
  })
})

describe('autoAllocate', () => {
  const views = (asOf = AS_OF) =>
    [
      order({ id: 'late', date: '2026-02-20', dueDate: '2026-03-20', total: 5000 }),
      order({ id: 'early', date: '2026-01-01', dueDate: '2026-01-31', total: 3000 }),
      order({ id: 'mid', date: '2026-02-01', dueDate: '2026-03-03', total: 4000 }),
    ].map((o) => orderView(o, [], asOf))

  it('applies FIFO by due date (oldest due first)', () => {
    expect(autoAllocate(12_000, views())).toEqual([
      { orderId: 'early', amount: 3000 },
      { orderId: 'mid', amount: 4000 },
      { orderId: 'late', amount: 5000 },
    ])
  })

  it('partially fills the last order touched', () => {
    expect(autoAllocate(5000, views())).toEqual([
      { orderId: 'early', amount: 3000 },
      { orderId: 'mid', amount: 2000 },
    ])
  })

  it('leaves remainder unallocated when payment exceeds all balances', () => {
    const a = autoAllocate(15_000.5, views())
    const allocated = a.reduce((s, x) => s + x.amount, 0)
    expect(allocated).toBe(12_000)
    expect(15_000.5 - allocated).toBeCloseTo(3000.5)
  })

  it('skips fully paid orders and uses remaining balance', () => {
    const o1 = order({ id: 'paid', dueDate: '2026-01-01', total: 1000 })
    const o2 = order({ id: 'half', dueDate: '2026-02-01', total: 1000 })
    const p = payment({ amount: 1500, allocations: [{ orderId: 'paid', amount: 1000 }, { orderId: 'half', amount: 500 }] })
    const vs = [o1, o2].map((o) => orderView(o, [p], AS_OF))
    expect(autoAllocate(800, vs)).toEqual([{ orderId: 'half', amount: 500 }])
  })

  it('returns nothing for zero amount or no orders', () => {
    expect(autoAllocate(0, views())).toEqual([])
    expect(autoAllocate(1000, [])).toEqual([])
  })

  it('does not mutate the input order', () => {
    const vs = views()
    const ids = vs.map((v) => v.order.id)
    autoAllocate(100, vs)
    expect(vs.map((v) => v.order.id)).toEqual(ids)
  })
})

describe('projectedUsage', () => {
  const c = cust({ creditLimit: 100_000 })

  it('outstanding basis: adds the new order to the outstanding balance', () => {
    const s = summarizeCustomer(c, { orders: [order({ id: 'q', total: 70_000 })], payments: [payment({ amount: 10_000, allocations: [{ orderId: 'q', amount: 10_000 }] })] }, S, AS_OF)
    expect(projectedUsage(s, 10_000, S)).toEqual({ value: 70_000, status: 'ok', pct: 70 })
    expect(projectedUsage(s, 25_000, S).status).toBe('warning')
    const atLimit = projectedUsage(s, 40_000, S)
    expect(atLimit.value).toBe(100_000)
    expect(atLimit.status).toBe('exceeded')
    expect(projectedUsage(s, 50_000, S).pct).toBeCloseTo(110)
  })

  it('outstanding basis: advance credit offsets the new order', () => {
    const s = summarizeCustomer(c, { orders: [], payments: [payment({ amount: 30_000 })] }, S, AS_OF)
    expect(projectedUsage(s, 20_000, S).value).toBe(0)
    expect(projectedUsage(s, 50_000, S).value).toBe(20_000)
  })

  it('purchases basis: adds to total purchases', () => {
    const s = summarizeCustomer(c, { orders: [order({ id: 'r', total: 90_000 })], payments: [payment({ amount: 90_000, allocations: [{ orderId: 'r', amount: 90_000 }] })] }, PURCHASES, AS_OF)
    const p = projectedUsage(s, 10_000, PURCHASES)
    expect(p.value).toBe(100_000)
    expect(p.status).toBe('exceeded')
  })

  it('negative extra (editing an order down) lowers projection', () => {
    const s = summarizeCustomer(c, { orders: [order({ total: 100_000 })], payments: [] }, S, AS_OF)
    expect(s.limitStatus).toBe('exceeded')
    expect(projectedUsage(s, -30_000, S)).toMatchObject({ value: 70_000, status: 'ok' })
  })

  it('zero limit gives Infinity pct', () => {
    const z = summarizeCustomer(cust({ creditLimit: 0 }), { orders: [], payments: [] }, S, AS_OF)
    expect(projectedUsage(z, 1, S)).toMatchObject({ status: 'exceeded', pct: Infinity })
  })
})

describe('agingFor', () => {
  it('puts each unpaid balance in the right bucket (boundaries inclusive)', () => {
    const asOf = '2026-06-30'
    const mk = (id: string, daysLate: number, total: number) => order({ id, date: addDays(asOf, -daysLate - 30), dueDate: addDays(asOf, -daysLate), total })
    const orders = [
      mk('g', -5, 100), // in grace
      mk('due', 0, 200), // due today => current
      mk('l1', 1, 300),
      mk('l30', 30, 400),
      mk('l31', 31, 500),
      mk('l60', 60, 600),
      mk('l61', 61, 700),
      mk('l90', 90, 800),
      mk('l91', 91, 900),
      mk('paid', 200, 1000),
    ]
    const p = payment({ amount: 1050, allocations: [{ orderId: 'paid', amount: 1000 }, { orderId: 'l91', amount: 50 }] })
    const s = summarizeCustomer(cust({ creditLimit: 1_000_000 }), { orders, payments: [p] }, S, asOf)
    expect(agingFor(s)).toEqual({ current: 300, d1_30: 700, d31_60: 1100, d61_90: 1500, d90p: 850 })
  })

  it('all zeros for a customer with no balance', () => {
    const s = summarizeCustomer(cust(), { orders: [], payments: [] }, S, AS_OF)
    expect(agingFor(s)).toEqual({ current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 })
  })
})

describe('ledger', () => {
  it('orders chronologically with running balance; order before payment on same day', () => {
    const o1 = order({ id: 'l1', orderNo: 'ORD-1', date: '2026-01-05', total: 10_000 })
    const o2 = order({ id: 'l2', orderNo: 'ORD-2', date: '2026-02-01', total: 5000 })
    const p1 = payment({ date: '2026-02-01', amount: 8000, method: 'Cheque', reference: 'CHQ-9', allocations: [{ orderId: 'l1', amount: 8000 }] })
    const p2 = payment({ date: '2026-01-20', amount: 1000, method: 'Cash', allocations: [{ orderId: 'l1', amount: 1000 }] })
    const s = summarizeCustomer(cust(), { orders: [o2, o1], payments: [p1, p2] }, S, AS_OF)
    const rows = ledger(s)
    expect(rows.map((r) => [r.date, r.kind, r.ref, r.debit, r.credit, r.balance])).toEqual([
      ['2026-01-05', 'Order', 'ORD-1', 10_000, 0, 10_000],
      ['2026-01-20', 'Payment', 'Cash', 0, 1000, 9000],
      ['2026-02-01', 'Order', 'ORD-2', 5000, 0, 14_000],
      ['2026-02-01', 'Payment', 'Cheque · CHQ-9', 0, 8000, 6000],
    ])
    expect(rows.at(-1)!.balance).toBe(s.outstanding)
  })

  it('can go negative with advance payments', () => {
    const s = summarizeCustomer(cust(), { orders: [order({ date: '2026-01-01', total: 100 })], payments: [payment({ date: '2026-01-02', amount: 250 })] }, S, AS_OF)
    expect(ledger(s).map((r) => r.balance)).toEqual([100, -150])
  })
})

describe('seed data', () => {
  const data = buildSeed()
  const byName = (asOf: string, settings: Settings) =>
    Object.fromEntries(data.customers.map((c) => [c.name, summarizeCustomer(c, data, settings, asOf)]))
  const asOf = addDays(data.customers[0].createdAt, 150) // == today() at seed time

  it('has 10 customers and every allocation fits its order balance', () => {
    expect(data.customers).toHaveLength(10)
    for (const o of data.orders) {
      const v = orderView(o, data.payments, asOf)
      expect(v.paid).toBeLessThanOrEqual(v.total + 0.004)
    }
    for (const p of data.payments) expect(allocatedTotal(p)).toBeLessThanOrEqual(p.amount + 0.004)
  })

  it('outstanding basis: Silk Route & Heritage exceeded; Royal Weave, Blue Loom, Elite near limit', () => {
    const s = byName(asOf, S)
    const status = (st: string) => Object.keys(s).filter((n) => s[n].limitStatus === st).sort()
    expect(status('exceeded')).toEqual(['Heritage Sarees', 'Silk Route Garments'])
    expect(status('warning')).toEqual(['Blue Loom Fashions', 'Elite Uniforms', 'Royal Weave Boutique'])
    expect(s['Silk Route Garments'].outstanding).toBe(623_500)
    expect(s['Heritage Sarees'].outstanding).toBe(144_000)
    expect(s['Royal Weave Boutique'].outstanding).toBe(150_000)
    expect(s['Prime Tailors'].outstanding).toBe(0)
    expect(s['Kids Corner Apparel'].outstanding).toBe(-15_000)
  })

  it('purchases basis flags six customers', () => {
    const s = byName(asOf, PURCHASES)
    expect(Object.keys(s).filter((n) => s[n].limitStatus === 'exceeded').sort()).toEqual([
      'Blue Loom Fashions',
      'Cotton Craft Ltd',
      'Elite Uniforms',
      'Heritage Sarees',
      'Royal Weave Boutique',
      'Silk Route Garments',
    ])
  })
})

describe('advance credit is applied to open orders (review fixes)', () => {
  it('an unallocated advance covers a later overdue order — customer is not overdue', () => {
    const o = order({ id: 'adv1', date: '2026-01-01', dueDate: '2026-01-31', total: 40_000 })
    const p = payment({ date: '2025-12-20', amount: 50_000, allocations: [] })
    const s = summarizeCustomer(cust(), { orders: [o], payments: [p] }, S, AS_OF)
    expect(s.outstanding).toBe(-10_000)
    expect(s.overdueAmount).toBe(0)
    expect(s.overdueOrders).toBe(0)
    expect(s.orders[0].status).toBe('Paid')
    expect(s.orders[0].credit).toBe(40_000)
    expect(agingFor(s).d31_60).toBe(0)
  })

  it('credit is applied oldest due first and partially', () => {
    const a = order({ id: 'ca', date: '2026-01-01', dueDate: '2026-01-31', total: 30_000 })
    const b = order({ id: 'cb', date: '2026-02-01', dueDate: '2026-03-03', total: 30_000 })
    const p = payment({ amount: 40_000, allocations: [] })
    const s = summarizeCustomer(cust(), { orders: [a, b], payments: [p] }, S, AS_OF)
    const va = s.orders.find((v) => v.order.id === 'ca')!
    const vb = s.orders.find((v) => v.order.id === 'cb')!
    expect(va.status).toBe('Paid')
    expect(vb.balance).toBe(20_000)
    expect(vb.status).toBe('Overdue')
    expect(s.overdueAmount).toBe(20_000)
    expect(s.overdueAmount).toBe(s.outstanding)
  })

  it('over-allocation after an order is reduced flows to the next open order', () => {
    const a = order({ id: 'ra', total: 30_000 }) // was 40k, fully paid, then edited down
    const b = order({ id: 'rb', total: 25_000 })
    const p = payment({ amount: 40_000, allocations: [{ orderId: 'ra', amount: 40_000 }] })
    const s = summarizeCustomer(cust(), { orders: [a, b], payments: [p] }, S, AS_OF)
    expect(s.orders.find((v) => v.order.id === 'rb')!.balance).toBe(15_000)
    expect(s.outstanding).toBe(15_000)
  })

  it('allocations to a deleted order become credit', () => {
    const b = order({ id: 'da', total: 25_000 })
    const p = payment({ amount: 10_000, allocations: [{ orderId: 'gone', amount: 10_000 }] })
    const s = summarizeCustomer(cust(), { orders: [b], payments: [p] }, S, AS_OF)
    expect(s.orders[0].balance).toBe(15_000)
  })

  it('orderTotal sums rounded line amounts and round2 handles float edge cases', () => {
    const o = order({ items: [1, 2, 3].map((n) => ({ id: `l${n}`, product: 'x', quantity: 3, unit: 'm', rate: 0.335 })) })
    expect(orderTotal(o)).toBe(3.03)
    expect(round2(1.005)).toBe(1.01)
  })
})

describe('allocateHistory (opening orders & payments)', () => {
  it('applies each payment to orders existing on its date, oldest due first, leftovers become advance', () => {
    const o1 = order({ id: 'h1', date: '2026-01-01', dueDate: '2026-01-31', total: 30_000 })
    const o2 = order({ id: 'h2', date: '2026-02-01', dueDate: '2026-03-03', total: 20_000 })
    const pays = allocateHistory([o1, o2], [
      payment({ id: 'hp2', date: '2026-02-15', amount: 25_000 }),
      payment({ id: 'hp1', date: '2026-01-10', amount: 10_000 }), // before o2 existed
    ])
    const byId = Object.fromEntries(pays.map((p) => [p.id, p]))
    expect(byId.hp1.allocations).toEqual([{ orderId: 'h1', amount: 10_000 }])
    expect(byId.hp2.allocations).toEqual([{ orderId: 'h1', amount: 20_000 }, { orderId: 'h2', amount: 5_000 }])
    const s = summarizeCustomer(cust(), { orders: [o1, o2], payments: pays }, S, AS_OF)
    expect(s.outstanding).toBe(15_000)
    expect(s.orders.find((v) => v.order.id === 'h1')!.status).toBe('Paid')
  })
  it('a payment dated before any order stays as an advance and is credited later', () => {
    const o = order({ id: 'h3', date: '2026-02-01', dueDate: '2026-02-10', total: 10_000 })
    const [p] = allocateHistory([o], [payment({ date: '2026-01-05', amount: 4_000 })])
    expect(p.allocations).toEqual([])
    const s = summarizeCustomer(cust(), { orders: [o], payments: [p] }, S, AS_OF)
    expect(s.orders[0].balance).toBe(6_000)
  })
})
