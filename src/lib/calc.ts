import { diffDays } from './dates'
import type { Customer, Data, ISODate, Order, Payment, Settings } from './types'

export const round2 = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100

export function lineTotal(quantity: number, rate: number): number {
  return round2((quantity || 0) * (rate || 0))
}

export function orderTotal(o: Order): number {
  return round2(o.items.reduce((s, i) => s + lineTotal(i.quantity, i.rate), 0))
}

export function allocatedTotal(p: Payment): number {
  return round2(p.allocations.reduce((s, a) => s + a.amount, 0))
}

export function unallocated(p: Payment): number {
  return round2(p.amount - allocatedTotal(p))
}

export type OrderStatus = 'Paid' | 'Partially paid' | 'In grace' | 'Overdue'

export interface OrderView {
  order: Order
  total: number
  /** amount explicitly allocated from payments */
  paid: number
  /** customer advance/credit automatically applied to this order (oldest due first) */
  credit: number
  balance: number
  status: OrderStatus
  /** positive = days left in grace, negative = days overdue */
  daysToDue: number
}

export function orderView(order: Order, payments: Payment[], asOf: ISODate, credit = 0): OrderView {
  const total = orderTotal(order)
  const paid = round2(
    payments.reduce((s, p) => s + p.allocations.filter((a) => a.orderId === order.id).reduce((x, a) => x + a.amount, 0), 0),
  )
  const balance = round2(Math.max(0, total - paid - credit))
  const daysToDue = diffDays(asOf, order.dueDate)
  let status: OrderStatus
  if (balance <= 0.004) status = 'Paid'
  else if (daysToDue < 0) status = 'Overdue'
  else if (paid + credit > 0) status = 'Partially paid'
  else status = 'In grace'
  return { order, total, paid, credit, balance, status, daysToDue }
}

/**
 * Builds order views for one customer. Money not effectively covering an order through
 * explicit allocations (unallocated advances, over-allocations after an order was reduced,
 * allocations to deleted orders) forms a credit pool that is applied oldest-due-first,
 * so per-order balances always agree with the customer's outstanding balance.
 */
export function customerOrderViews(orders: Order[], payments: Payment[], asOf: ISODate): OrderView[] {
  const base = orders.map((o) => orderView(o, payments, asOf))
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0)
  const covered = base.reduce((s, v) => s + Math.min(v.paid, v.total), 0)
  let pool = round2(totalPaid - covered)
  if (pool <= 0) return base
  const byDue = [...base].sort((a, b) => a.order.dueDate.localeCompare(b.order.dueDate) || a.order.date.localeCompare(b.order.date))
  const credit = new Map<string, number>()
  for (const v of byDue) {
    if (pool <= 0) break
    const take = round2(Math.min(pool, v.balance))
    if (take > 0) credit.set(v.order.id, take)
    pool = round2(pool - take)
  }
  return base.map((v) => (credit.has(v.order.id) ? orderView(v.order, payments, asOf, credit.get(v.order.id)) : v))
}

export type LimitStatus = 'ok' | 'warning' | 'exceeded'

export interface CustomerSummary {
  customer: Customer
  orders: OrderView[]
  payments: Payment[]
  totalPurchases: number
  totalPaid: number
  /** purchases - payments; negative means the customer has credit/advance */
  outstanding: number
  overdueAmount: number
  overdueOrders: number
  oldestOverdueDays: number
  /** value compared against the limit (depends on limit basis) */
  limitValue: number
  usagePct: number
  limitStatus: LimitStatus
  availableCredit: number
  lastPaymentDate: ISODate | null
}

export function limitStatusFor(value: number, limit: number, warningPct: number): LimitStatus {
  if (limit <= 0) return value > 0 ? 'exceeded' : 'ok'
  const pct = (value / limit) * 100
  if (pct >= 100) return 'exceeded'
  if (pct >= warningPct) return 'warning'
  return 'ok'
}

export function summarizeCustomer(
  customer: Customer,
  data: Pick<Data, 'orders' | 'payments'>,
  settings: Settings,
  asOf: ISODate,
): CustomerSummary {
  const custPayments = data.payments.filter((p) => p.customerId === customer.id)
  const orders = customerOrderViews(
    data.orders.filter((o) => o.customerId === customer.id),
    custPayments,
    asOf,
  ).sort((a, b) => b.order.date.localeCompare(a.order.date))
  const totalPurchases = round2(orders.reduce((s, o) => s + o.total, 0))
  const totalPaid = round2(custPayments.reduce((s, p) => s + p.amount, 0))
  const outstanding = round2(totalPurchases - totalPaid)
  const overdue = orders.filter((o) => o.status === 'Overdue')
  const overdueAmount = round2(overdue.reduce((s, o) => s + o.balance, 0))
  const oldestOverdueDays = overdue.reduce((m, o) => Math.max(m, -o.daysToDue), 0)
  const limitValue = settings.limitBasis === 'outstanding' ? Math.max(0, outstanding) : totalPurchases
  const usagePct = customer.creditLimit > 0 ? (limitValue / customer.creditLimit) * 100 : limitValue > 0 ? Infinity : 0
  const lastPaymentDate = custPayments.reduce<ISODate | null>((m, p) => (!m || p.date > m ? p.date : m), null)
  return {
    customer,
    orders,
    payments: [...custPayments].sort((a, b) => b.date.localeCompare(a.date)),
    totalPurchases,
    totalPaid,
    outstanding,
    overdueAmount,
    overdueOrders: overdue.length,
    oldestOverdueDays,
    limitValue,
    usagePct,
    limitStatus: limitStatusFor(limitValue, customer.creditLimit, settings.warningThreshold),
    availableCredit: round2(customer.creditLimit - limitValue),
    lastPaymentDate,
  }
}

/**
 * Suggest how a payment should be broken down across open orders:
 * oldest due date first (FIFO). Any remainder stays unallocated (advance).
 */
export function autoAllocate(amount: number, openOrders: OrderView[]) {
  let remaining = round2(amount)
  const allocations: { orderId: string; amount: number }[] = []
  const sorted = [...openOrders].filter((o) => o.balance > 0).sort((a, b) => a.order.dueDate.localeCompare(b.order.dueDate))
  for (const o of sorted) {
    if (remaining <= 0) break
    const take = round2(Math.min(remaining, o.balance))
    allocations.push({ orderId: o.order.id, amount: take })
    remaining = round2(remaining - take)
  }
  return allocations
}

/** Projected limit status if a new order of `amount` were added. */
export function projectedUsage(summary: CustomerSummary, extraAmount: number, settings: Settings) {
  const base = settings.limitBasis === 'outstanding' ? Math.max(0, summary.outstanding + extraAmount) : summary.totalPurchases + extraAmount
  return {
    value: round2(base),
    status: limitStatusFor(base, summary.customer.creditLimit, settings.warningThreshold),
    pct: summary.customer.creditLimit > 0 ? (base / summary.customer.creditLimit) * 100 : base > 0 ? Infinity : 0,
  }
}

export type AgingBucket = 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90p'
export const AGING_LABELS: Record<AgingBucket, string> = {
  current: 'In grace',
  d1_30: '1–30 days overdue',
  d31_60: '31–60 days',
  d61_90: '61–90 days',
  d90p: '90+ days',
}

export function agingFor(summary: CustomerSummary): Record<AgingBucket, number> {
  const r: Record<AgingBucket, number> = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 }
  for (const o of summary.orders) {
    if (o.balance <= 0) continue
    const late = -o.daysToDue
    const k: AgingBucket = late <= 0 ? 'current' : late <= 30 ? 'd1_30' : late <= 60 ? 'd31_60' : late <= 90 ? 'd61_90' : 'd90p'
    r[k] = round2(r[k] + o.balance)
  }
  return r
}

export interface LedgerRow {
  date: ISODate
  kind: 'Order' | 'Payment'
  ref: string
  debit: number
  credit: number
  balance: number
  id: string
}

/** Customer statement with running balance. */
export function ledger(summary: CustomerSummary): LedgerRow[] {
  const rows: Omit<LedgerRow, 'balance'>[] = [
    ...summary.orders.map((o) => ({ date: o.order.date, kind: 'Order' as const, ref: o.order.orderNo, debit: o.total, credit: 0, id: o.order.id })),
    ...summary.payments.map((p) => ({
      date: p.date,
      kind: 'Payment' as const,
      ref: `${p.method}${p.reference ? ' · ' + p.reference : ''}`,
      debit: 0,
      credit: p.amount,
      id: p.id,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === 'Order' ? -1 : 1))
  let bal = 0
  return rows.map((r) => {
    bal = round2(bal + r.debit - r.credit)
    return { ...r, balance: bal }
  })
}

/** Comparator for usage percentages that tolerates Infinity (zero-limit customers). */
export function compareUsageDesc(a: number, b: number): number {
  if (a === b) return 0
  return a > b ? -1 : 1
}

/**
 * Break down a set of historical payments across historical orders, in date order:
 * each payment goes to the orders that existed on its date, oldest due date first.
 * Anything left over stays unallocated (advance) and is applied later as credit.
 */
export function allocateHistory(orders: Order[], payments: Payment[]): Payment[] {
  const done: Payment[] = []
  for (const p of [...payments].sort((a, b) => a.date.localeCompare(b.date))) {
    const open = orders.filter((o) => o.date <= p.date).map((o) => orderView(o, done, p.date))
    done.push({ ...p, allocations: autoAllocate(p.amount, open) })
  }
  return done
}

/** Order numbers starting with this mark an old balance brought forward when the customer was added. */
export const OPENING_PREFIX = 'OB-'
export const OPENING_PRODUCT = 'Opening balance (brought forward)'
export const isOpeningOrder = (o: Pick<Order, 'orderNo'>) => o.orderNo.startsWith(OPENING_PREFIX)
