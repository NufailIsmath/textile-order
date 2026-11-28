import { diffDays } from './dates'
import type { Customer, Data, ISODate, Order, Payment, Settings } from './types'

export const round2 = (n: number) => Math.round(n * 100) / 100

export function orderTotal(o: Order): number {
  return round2(o.items.reduce((s, i) => s + i.quantity * i.rate, 0))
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
  paid: number
  balance: number
  status: OrderStatus
  /** positive = days left in grace, negative = days overdue */
  daysToDue: number
}

export function orderView(order: Order, payments: Payment[], asOf: ISODate): OrderView {
  const total = orderTotal(order)
  const paid = round2(
    payments.reduce((s, p) => s + p.allocations.filter((a) => a.orderId === order.id).reduce((x, a) => x + a.amount, 0), 0),
  )
  const balance = round2(Math.max(0, total - paid))
  const daysToDue = diffDays(asOf, order.dueDate)
  let status: OrderStatus
  if (balance <= 0.004) status = 'Paid'
  else if (daysToDue < 0) status = 'Overdue'
  else if (paid > 0) status = 'Partially paid'
  else status = 'In grace'
  return { order, total, paid, balance, status, daysToDue }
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
  const orders = data.orders
    .filter((o) => o.customerId === customer.id)
    .map((o) => orderView(o, custPayments, asOf))
    .sort((a, b) => b.order.date.localeCompare(a.order.date))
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
    pct: summary.customer.creditLimit > 0 ? (base / summary.customer.creditLimit) * 100 : Infinity,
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
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'Order' ? -1 : 1))
  let bal = 0
  return rows.map((r) => {
    bal = round2(bal + r.debit - r.credit)
    return { ...r, balance: bal }
  })
}
