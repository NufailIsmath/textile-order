import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { OrderForm, PaymentForm } from '../components/forms'
import { Button, Card, EmptyState, Input, OrderStatusBadge, PageHeader, Select, StatusIcon, Table, Td, Th, cx, STATUS_LABEL, CardList, OrderNo, Amount } from '../components/ui'
import { round2, type OrderStatus } from '../lib/calc'
import { formatDate } from '../lib/dates'
import { useMoney, useStore } from '../lib/store'
import type { Order } from '../lib/types'

const STATUSES: OrderStatus[] = ['In grace', 'Partially paid', 'Overdue', 'Paid']

export default function Orders() {
  const { summaries, data } = useStore()
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const [customer, setCustomer] = useState('')
  const [q, setQ] = useState('')
  const [modal, setModal] = useState<{ order?: Order } | null>(null)
  const [pay, setPay] = useState<{ customerId: string; orderId: string } | null>(null)

  const all = summaries.flatMap((s) => s.orders.map((o) => ({ ...o, customer: s.customer, limitStatus: s.limitStatus })))
  const rows = all
    .filter((o) => (!status || o.status === status) && (!customer || o.customer.id === customer))
    .filter((o) => !q.trim() || [o.order.orderNo, o.customer.name, ...o.order.items.map((i) => i.product)].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => b.order.date.localeCompare(a.order.date))
  const totals = { total: round2(rows.reduce((s, r) => s + r.total, 0)), balance: round2(rows.reduce((s, r) => s + r.balance, 0)) }

  return (
    <>
      <PageHeader title="Orders" subtitle={`${all.length} orders · due date = order date + customer grace period`} actions={<Button onClick={() => setModal({})} disabled={!data.customers.length}>+ New order</Button>} />
      <Card bodyClass="">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <Input type="search" placeholder="Search order no., customer, fabric…" value={q} onChange={(e) => setQ(e.target.value)} className="!w-full sm:!w-72" aria-label="Search orders" />
          <Select aria-label="Customer filter" value={customer} onChange={(e) => setCustomer(e.target.value)} className="min-w-0 flex-1 sm:!w-auto sm:flex-none">
            <option value="">All customers</option>
            {summaries.map((s) => <option key={s.customer.id} value={s.customer.id}>{s.customer.name}</option>)}
          </Select>
          <Select aria-label="Status filter" value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})} className="min-w-0 flex-1 sm:!w-auto sm:flex-none">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          <span className="w-full text-sm text-slate-500 sm:ml-auto sm:w-auto">Showing {rows.length} · Balance <strong className="tabular text-slate-900">{money(totals.balance)}</strong></span>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="No orders found" body={all.length ? 'Try clearing the filters above.' : data.customers.length ? 'Create the first order for a customer.' : 'Add a customer first, then record their orders here.'} action={!all.length && data.customers.length > 0 && <Button onClick={() => setModal({})}>+ New order</Button>} />
        ) : (
          <>
          <CardList>
            {rows.map((o) => (
              <li key={o.order.id} data-testid="order-card" className={cx('border-l-4 px-4 py-3', o.status === 'Overdue' ? 'border-l-red-600 bg-red-50/60' : o.status === 'Paid' ? 'border-l-emerald-500' : 'border-l-transparent')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900"><OrderNo orderNo={o.order.orderNo} /></p>
                    <Link to={`/customers/${o.customer.id}`} className={cx('block truncate text-sm', o.limitStatus === 'exceeded' ? 'font-medium text-red-700' : 'text-indigo-700')}>{o.customer.name}</Link>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={cx('tabular font-semibold', o.status === 'Overdue' ? 'text-red-700' : 'text-slate-900')}><Amount compact value={money(o.balance)} /></p>
                    <p className="text-[11px] text-slate-500">of <Amount compact value={money(o.total)} /></p>
                  </div>
                </div>
                <p className="mt-1 truncate text-xs text-slate-500">{o.order.items.map((i) => i.product).join(', ')}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <OrderStatusBadge status={o.status} daysToDue={o.daysToDue} />
                  <span className={cx('text-xs', o.status === 'Overdue' ? 'font-medium text-red-700' : 'text-slate-500')}>Due {formatDate(o.order.dueDate)}</span>
                </div>
                <div className="mt-3 flex gap-2">
                  {o.balance > 0 && <Button className="flex-1" variant="secondary" onClick={() => setPay({ customerId: o.customer.id, orderId: o.order.id })}>Record payment</Button>}
                  <Button className="flex-1" variant="ghost" onClick={() => setModal({ order: o.order })}>Edit</Button>
                </div>
              </li>
            ))}
            <li className="flex justify-between bg-slate-50 px-4 py-3 text-sm font-semibold"><span>Balance ({rows.length})</span><span className="tabular"><Amount compact value={money(totals.balance)} /></span></li>
          </CardList>
          <div className="hidden md:block">
          <Table>
            <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Items</Th><Th>Date</Th><Th>Due</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Balance</Th><Th>Status</Th><Th right /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((o) => (
                <tr key={o.order.id} className={cx('hover:bg-slate-50', o.status === 'Overdue' && 'bg-red-50/40')}>
                  <Td className="font-medium"><OrderNo orderNo={o.order.orderNo} /></Td>
                  <Td><Link to={`/customers/${o.customer.id}`} className={cx('inline-flex items-center gap-1 hover:underline', o.limitStatus === 'exceeded' ? 'font-medium text-red-700' : 'text-indigo-700')} title={o.limitStatus === 'exceeded' ? 'Customer is over their maximum limit' : undefined}>{o.limitStatus === 'exceeded' && <StatusIcon status="exceeded" />}{o.customer.name}</Link></Td>
                  <Td className="max-w-[220px] truncate text-slate-500" >{o.order.items.map((i) => i.product).join(', ')}</Td>
                  <Td>{formatDate(o.order.date)}</Td>
                  <Td className={o.status === 'Overdue' ? 'text-red-600' : ''}>{formatDate(o.order.dueDate)}</Td>
                  <Td right>{money(o.total)}</Td>
                  <Td right className="text-emerald-700">{money(o.paid)}</Td>
                  <Td right className={cx('font-semibold', o.status === 'Overdue' && 'text-red-600')}>{money(o.balance)}</Td>
                  <Td><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></Td>
                  <Td right>
                    <div className="flex justify-end gap-1">
                      {o.balance > 0 && <Button size="sm" variant="secondary" onClick={() => setPay({ customerId: o.customer.id, orderId: o.order.id })}>Pay</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setModal({ order: o.order })}>Edit</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 font-semibold">
              <tr><Td colSpan={5}>Total ({rows.length})</Td><Td right>{money(totals.total)}</Td><Td right className="text-emerald-700">{money(round2(totals.total - totals.balance))}</Td><Td right>{money(totals.balance)}</Td><Td colSpan={2} /></tr>
            </tfoot>
          </Table>
          </div>
          </>
        )}
      </Card>
      {modal && <OrderForm open initial={modal.order} customerId={customer || undefined} onClose={() => setModal(null)} />}
      {pay && <PaymentForm open customerId={pay.customerId} orderId={pay.orderId} onClose={() => setPay(null)} />}
    </>
  )
}
