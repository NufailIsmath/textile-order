import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CustomerForm, OrderForm, PaymentForm } from '../components/forms'
import { Button, Card, ConfirmButton, EmptyState, GraceExceededBadge, LimitBadge, OrderStatusBadge, PageHeader, StatCard, Table, Tabs, Td, Th, UsageMeter, cx, useToast, CardList, OrderNo, Amount } from '../components/ui'
import { allocatedTotal, ledger, unallocated } from '../lib/calc'
import { formatDate } from '../lib/dates'
import { memberName } from '../lib/scope'
import { useMoney, useStore } from '../lib/store'
import type { Order, Payment } from '../lib/types'

type Tab = 'orders' | 'payments' | 'statement'

export default function CustomerDetail() {
  const { id = '' } = useParams()
  const { summaryFor, data, deleteCustomer, deleteOrder, deletePayment, mode, members, me, upsertCustomer } = useStore()
  const money = useMoney()
  const toast = useToast()
  const nav = useNavigate()
  const s = summaryFor(id)
  const [tab, setTab] = useState<Tab>('orders')
  const [editCustomer, setEditCustomer] = useState(false)
  const [orderModal, setOrderModal] = useState<{ order?: Order } | null>(null)
  const [payModal, setPayModal] = useState<{ payment?: Payment; orderId?: string } | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  if (!s)
    return (
      <Card>
        <EmptyState title="Customer not found" action={<Link to="/customers"><Button variant="secondary">Back to customers</Button></Link>} />
      </Card>
    )

  const c = s.customer
  const red = s.limitStatus === 'exceeded'
  const orderNo = (oid: string) => data.orders.find((o) => o.id === oid)?.orderNo ?? 'deleted order'
  const basisLabel = data.settings.limitBasis === 'outstanding' ? 'Outstanding' : 'Total purchases'

  return (
    <>
      <div className="no-print mb-2 text-sm"><Link to="/customers" className="text-slate-500 hover:text-slate-800">← Customers</Link></div>
      <PageHeader
        title={<span className={cx('flex flex-wrap items-center gap-3', red && 'text-red-700')}>{c.name}<LimitBadge status={s.limitStatus} /><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /></span>}
        subtitle={[c.contactPerson, c.phone, c.email].filter(Boolean).join(' · ') || 'No contact details'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditCustomer(true)}>Edit customer</Button>
            <Button variant="secondary" onClick={() => setPayModal({})}>Record payment</Button>
            <Button onClick={() => setOrderModal({})}>+ New order</Button>
          </>
        }
      />

      {red && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
          <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0" fill="currentColor"><path fillRule="evenodd" d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.6A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.8L8.5 2.6ZM10 7a.8.8 0 0 0-.8.8v3.5a.8.8 0 0 0 1.6 0V7.8A.8.8 0 0 0 10 7Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" /></svg>
          <div>
            <p className="font-semibold">Maximum purchase limit reached</p>
            <p>{basisLabel} of {money(s.limitValue)} has {s.limitValue > c.creditLimit ? 'exceeded' : 'reached'} the {money(c.creditLimit)} limit by {money(Math.max(0, s.limitValue - c.creditLimit))}. Collect payment before accepting new orders.</p>
          </div>
        </div>
      )}

      {s.overdueOrders > 0 && (
        <div role="alert" data-testid="grace-alert" className="mb-6 flex items-start gap-3 rounded-xl bg-red-600 p-4 text-sm text-white shadow-sm">
          <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-12.25a.75.75 0 0 0-1.5 0V10c0 .2.08.39.22.53l2.5 2.5a.75.75 0 1 0 1.06-1.06l-2.28-2.28V5.75Z" clipRule="evenodd" /></svg>
          <div>
            <p className="font-semibold">Grace period exceeded</p>
            <p>
              {s.overdueOrders} order{s.overdueOrders === 1 ? ' is' : 's are'} past the {c.gracePeriodDays}-day grace period with{' '}
              <strong className="tabular">{money(s.overdueAmount)}</strong> unpaid (oldest {s.oldestOverdueDays} day{s.oldestOverdueDays === 1 ? '' : 's'} late).
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Credit profile" className={cx(red && 'ring-red-300')}>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Maximum purchase limit</dt><dd className="tabular font-semibold">{money(c.creditLimit)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Grace period</dt><dd className="font-semibold">{c.gracePeriodDays} days</dd></div>
            {mode === 'cloud' && (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Managed by</dt>
                <dd>
                  <select
                    aria-label="Managed by"
                    data-testid="managed-by-select"
                    value={c.managedBy ?? ''}
                    onChange={(e) => {
                      upsertCustomer({ ...c, managedBy: e.target.value })
                      toast(e.target.value ? `${c.name} is now managed by ${memberName(e.target.value, me)}` : `${c.name} is now unassigned`)
                    }}
                    className="max-w-[12rem] rounded-md border-0 bg-slate-50 py-1 pr-7 pl-2 text-sm font-semibold text-slate-900 ring-1 ring-slate-200"
                  >
                    <option value="">Unassigned</option>
                    {[...new Set([...members.map((m) => m.email.toLowerCase()), ...(c.managedBy ? [c.managedBy] : [])])].map((e) => (
                      <option key={e} value={e}>{memberName(e, me) === 'Me' ? `Me (${e})` : e}</option>
                    ))}
                  </select>
                </dd>
              </div>
            )}
            <div className="flex justify-between"><dt className="text-slate-500">{basisLabel}</dt><dd className={cx('tabular font-semibold', red && 'text-red-700')}>{money(s.limitValue)}</dd></div>
            <div className="pt-1"><UsageMeter pct={s.usagePct} status={s.limitStatus} /></div>
            <div className="flex justify-between border-t border-slate-100 pt-3">
              <dt className="text-slate-500">{s.availableCredit >= 0 ? 'Available to purchase' : 'Over limit by'}</dt>
              <dd className={cx('tabular font-semibold', s.availableCredit < 0 ? 'text-red-600' : 'text-emerald-700')}>{money(Math.abs(s.availableCredit))}</dd>
            </div>
            {c.address && <div className="flex justify-between gap-4"><dt className="text-slate-500">Address</dt><dd className="text-right">{c.address}</dd></div>}
            {c.notes && <p className="rounded-lg bg-slate-50 p-3 text-slate-600">{c.notes}</p>}
          </dl>
        </Card>
        <div className="grid grid-cols-2 gap-4 lg:col-span-2">
          <StatCard label="Total purchases" value={money(s.totalPurchases)} hint={`${s.orders.length} orders`} />
          <StatCard label="Total paid" value={money(s.totalPaid)} tone="green" hint={s.lastPaymentDate ? `Last on ${formatDate(s.lastPaymentDate)}` : 'No payments yet'} />
          <StatCard label={s.outstanding < 0 ? 'Advance / credit' : 'Outstanding'} value={money(Math.abs(s.outstanding))} tone={red ? 'red' : s.outstanding < 0 ? 'green' : 'default'} />
          <StatCard label="Grace period exceeded" value={money(s.overdueAmount)} tone={s.overdueAmount > 0 ? 'red' : 'green'} hint={s.overdueOrders ? `${s.overdueOrders} orders · oldest ${s.oldestOverdueDays} days late` : 'Nothing past grace period'} />
        </div>
      </div>

      <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'orders', label: `Orders (${s.orders.length})` }, { id: 'payments', label: `Payments (${s.payments.length})` }, { id: 'statement', label: 'Statement' }]} />
        {tab === 'statement' && <Button variant="secondary" onClick={() => window.print()} className="no-print">Print statement</Button>}
      </div>

      {tab === 'orders' && (
        <Card bodyClass="">
          {s.orders.length === 0 ? (
            <EmptyState title="No orders yet" action={<Button onClick={() => setOrderModal({})}>+ New order</Button>} />
          ) : (
            <>
            <CardList>
              {s.orders.map((o) => {
                const pays = s.payments.flatMap((p) => p.allocations.filter((a) => a.orderId === o.order.id).map((a) => ({ p, a })))
                const isOpen = expanded === o.order.id
                return (
                  <li key={o.order.id} data-testid="order-card" className={cx('border-l-4 px-4 py-3', o.status === 'Overdue' ? 'border-l-red-600 bg-red-50/60' : o.status === 'Paid' ? 'border-l-emerald-500' : 'border-l-transparent')}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900"><OrderNo orderNo={o.order.orderNo} /></p>
                        <p className="text-xs text-slate-500">{formatDate(o.order.date)} · due <span className={cx(o.status === 'Overdue' && 'font-medium text-red-700')}>{formatDate(o.order.dueDate)}</span></p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={cx('tabular font-semibold', o.status === 'Overdue' ? 'text-red-700' : 'text-slate-900')}><Amount compact value={money(o.balance)} /></p>
                        <p className="text-[11px] text-slate-500">of <Amount compact value={money(o.total)} /></p>
                      </div>
                    </div>
                    <div className="mt-2"><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></div>
                    {isOpen && (
                      <div className="mt-3 space-y-3 rounded-lg bg-white p-3 text-sm ring-1 ring-slate-200">
                        <ul className="space-y-1">
                          {o.order.items.map((i) => (
                            <li key={i.id} className="flex justify-between gap-3"><span className="min-w-0">{i.product} <span className="text-slate-500">· {i.quantity} {i.unit} × <Amount compact value={money(i.rate)} /></span></span><span className="tabular shrink-0"><Amount compact value={money(i.quantity * i.rate)} /></span></li>
                          ))}
                        </ul>
                        <div className="border-t border-slate-100 pt-2">
                          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment breakdown</p>
                          {pays.length === 0 && o.credit === 0 ? <p className="text-slate-500">No payments applied yet.</p> : (
                            <ul className="space-y-1">
                              {pays.map(({ p, a }) => <li key={p.id} className="flex justify-between gap-3"><span>{formatDate(p.date)} · {p.method}</span><span className="tabular text-emerald-700"><Amount compact value={money(a.amount)} /></span></li>)}
                              {o.credit > 0 && <li className="flex justify-between gap-3"><span>Advance credit applied</span><span className="tabular text-emerald-700"><Amount compact value={money(o.credit)} /></span></li>}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <Button variant="ghost" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : o.order.id)}>{isOpen ? 'Hide' : 'Details'}</Button>
                      {o.balance > 0 ? <Button variant="secondary" onClick={() => setPayModal({ orderId: o.order.id })}>Pay</Button> : <span />}
                      <Button variant="ghost" onClick={() => setOrderModal({ order: o.order })}>Edit</Button>
                    </div>
                  </li>
                )
              })}
            </CardList>
            <div className="hidden md:block">
            <Table sticky={false}>
              <thead><tr><Th /><Th>Order</Th><Th>Date</Th><Th>Due</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Balance</Th><Th>Status</Th><Th right>Actions</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.orders.map((o) => {
                  const pays = s.payments.flatMap((p) => p.allocations.filter((a) => a.orderId === o.order.id).map((a) => ({ p, a })))
                  const isOpen = expanded === o.order.id
                  return (
                    <Fragment key={o.order.id}>
                      <tr className={cx('hover:bg-slate-50', o.status === 'Overdue' && 'bg-red-50/40')}>
                        <Td className="w-8 !pr-0">
                          <button aria-label={isOpen ? 'Hide breakdown' : 'Show breakdown'} aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : o.order.id)} className="rounded p-1 text-slate-400 hover:bg-slate-200 cursor-pointer">
                            <svg viewBox="0 0 20 20" className={cx('h-4 w-4 transition-transform', isOpen && 'rotate-90')} fill="currentColor"><path d="M7.2 14.8a.75.75 0 0 1 0-1.06L10.94 10 7.2 6.27a.75.75 0 1 1 1.06-1.06l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0Z" /></svg>
                          </button>
                        </Td>
                        <Td className="font-medium"><OrderNo orderNo={o.order.orderNo} /></Td>
                        <Td>{formatDate(o.order.date)}</Td>
                        <Td className={o.status === 'Overdue' ? 'text-red-600' : ''}>{formatDate(o.order.dueDate)}</Td>
                        <Td right>{money(o.total)}</Td>
                        <Td right className="text-emerald-700">{money(o.paid)}</Td>
                        <Td right className={cx('font-semibold', o.status === 'Overdue' && 'text-red-600')}>{money(o.balance)}</Td>
                        <Td><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></Td>
                        <Td right>
                          <div className="flex justify-end gap-1">
                            {o.balance > 0 && <Button size="sm" variant="secondary" onClick={() => setPayModal({ orderId: o.order.id })}>Pay</Button>}
                            <Button size="sm" variant="ghost" onClick={() => setOrderModal({ order: o.order })}>Edit</Button>
                            <ConfirmButton size="sm" variant="dangerGhost" message={`Delete order ${o.order.orderNo}? Payments applied to it will become customer credit.`} onConfirm={() => { deleteOrder(o.order.id); toast(`Order ${o.order.orderNo} deleted`) }}>Delete</ConfirmButton>
                          </div>
                        </Td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={9} className="px-6 py-4">
                            <div className="grid gap-6 md:grid-cols-2">
                              <div>
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Items</p>
                                <ul className="space-y-1 text-sm">
                                  {o.order.items.map((i) => (
                                    <li key={i.id} className="flex justify-between gap-4"><span>{i.product} — {i.quantity} {i.unit} × {money(i.rate)}</span><span className="tabular">{money(i.quantity * i.rate)}</span></li>
                                  ))}
                                </ul>
                                {o.order.notes && <p className="mt-2 text-sm text-slate-500">{o.order.notes}</p>}
                              </div>
                              <div>
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment breakdown</p>
                                {pays.length === 0 ? (
                                  <p className="text-sm text-slate-500">No payments applied yet.</p>
                                ) : (
                                  <ul className="space-y-1 text-sm">
                                    {pays.map(({ p, a }) => (
                                      <li key={p.id} className="flex justify-between gap-4"><span>{formatDate(p.date)} · {p.method}{p.reference && ` · ${p.reference}`}</span><span className="tabular text-emerald-700">{money(a.amount)}</span></li>
                                    ))}
                                    <li className="flex justify-between border-t border-slate-200 pt-1 font-medium"><span>Remaining</span><span className="tabular">{money(o.balance)}</span></li>
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </Table>
            </div>
            </>
          )}
        </Card>
      )}

      {tab === 'payments' && (
        <Card bodyClass="">
          {s.payments.length === 0 ? (
            <EmptyState title="No payments recorded" action={<Button onClick={() => setPayModal({})}>Record payment</Button>} />
          ) : (
            <>
            <CardList>
              {s.payments.map((p) => (
                <li key={p.id} data-testid="payment-card" className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{formatDate(p.date)}</p>
                      <p className="text-xs text-slate-500">{p.method}{p.reference && ` · ${p.reference}`}</p>
                    </div>
                    <p className="tabular shrink-0 font-semibold text-emerald-700"><Amount compact value={money(p.amount)} /></p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {p.allocations.map((a) => <span key={a.orderId} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{orderNo(a.orderId)}: <span className="tabular font-medium"><Amount compact value={money(a.amount)} /></span></span>)}
                    {unallocated(p) > 0.004 && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Advance: <span className="tabular font-medium"><Amount compact value={money(unallocated(p))} /></span></span>}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button className="flex-1" variant="secondary" onClick={() => setPayModal({ payment: p })}>Edit breakdown</Button>
                    <ConfirmButton className="flex-1" variant="dangerGhost" message="Delete this payment?" onConfirm={() => deletePayment(p.id)}>Delete</ConfirmButton>
                  </div>
                </li>
              ))}
            </CardList>
            <div className="hidden md:block">
            <Table>
              <thead><tr><Th>Date</Th><Th>Method</Th><Th>Reference</Th><Th right>Amount</Th><Th>Breakdown</Th><Th right>Actions</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.payments.map((p) => (
                  <tr key={p.id} className="align-top hover:bg-slate-50">
                    <Td>{formatDate(p.date)}</Td>
                    <Td>{p.method}</Td>
                    <Td className="text-slate-500">{p.reference || '—'}</Td>
                    <Td right className="font-semibold text-emerald-700">{money(p.amount)}</Td>
                    <Td className="!whitespace-normal">
                      <div className="flex flex-wrap gap-1">
                        {p.allocations.map((a) => (
                          <span key={a.orderId} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{orderNo(a.orderId)}: <span className="tabular font-medium">{money(a.amount)}</span></span>
                        ))}
                        {unallocated(p) > 0.004 && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Advance: <span className="tabular font-medium">{money(unallocated(p))}</span></span>}
                        {allocatedTotal(p) === 0 && unallocated(p) <= 0 && <span className="text-xs text-slate-400">—</span>}
                      </div>
                    </Td>
                    <Td right>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setPayModal({ payment: p })}>Edit breakdown</Button>
                        <ConfirmButton size="sm" variant="dangerGhost" message="Delete this payment?" onConfirm={() => { deletePayment(p.id); toast('Payment deleted') }}>Delete</ConfirmButton>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            </div>
            </>
          )}
        </Card>
      )}

      {tab === 'statement' && (
        <Card title={`Statement of account — ${c.name}`} bodyClass="">
          {s.orders.length + s.payments.length === 0 ? (
            <EmptyState title="Nothing to show yet" />
          ) : (
            <>
            <CardList>
              {ledger(s).map((r) => {
                const hot = r.balance > 0 && r.balance >= c.creditLimit && data.settings.limitBasis === 'outstanding'
                return (
                  <li key={r.id} className={cx('flex items-center justify-between gap-3 px-4 py-3', hot && 'bg-red-50/60')}>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        <span className={cx('mr-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium', r.ref.startsWith('OB-') ? 'bg-violet-50 text-violet-700' : r.kind === 'Order' ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700')}>{r.ref.startsWith('OB-') ? 'Opening balance' : r.ref.startsWith('Other · Opening credit') ? 'Opening credit' : r.kind}</span>
                        {r.kind === 'Order' ? `+ ${money(r.debit)}` : `− ${money(r.credit)}`}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">{formatDate(r.date)} · {r.ref}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cx('tabular text-sm font-semibold', hot ? 'text-red-700' : 'text-slate-900')}><Amount compact value={money(r.balance)} /></p>
                      <p className="text-[11px] text-slate-500">balance</p>
                    </div>
                  </li>
                )
              })}
            </CardList>
            <div className="hidden md:block">
            <Table>
              <thead><tr><Th>Date</Th><Th>Type</Th><Th>Reference</Th><Th right>Debit (order)</Th><Th right>Credit (payment)</Th><Th right>Balance</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {ledger(s).map((r) => (
                  <tr key={r.id} className={cx(r.balance > 0 && r.balance >= c.creditLimit && data.settings.limitBasis === 'outstanding' && 'bg-red-50/60')}>
                    <Td>{formatDate(r.date)}</Td>
                    <Td><span className={cx('rounded px-1.5 py-0.5 text-xs font-medium', r.ref.startsWith('OB-') ? 'bg-violet-50 text-violet-700' : r.kind === 'Order' ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700')}>{r.ref.startsWith('OB-') ? 'Opening balance' : r.ref.startsWith('Other · Opening credit') ? 'Opening credit' : r.kind}</span></Td>
                    <Td>{r.ref}</Td>
                    <Td right>{r.debit ? money(r.debit) : ''}</Td>
                    <Td right className="text-emerald-700">{r.credit ? money(r.credit) : ''}</Td>
                    <Td right className={cx('font-semibold', r.balance > 0 && r.balance >= c.creditLimit && data.settings.limitBasis === 'outstanding' && 'text-red-700')}>{money(r.balance)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            </div>
            </>
          )}
        </Card>
      )}

      <div className="no-print mt-10 flex justify-end">
        <ConfirmButton variant="dangerGhost" message={`Delete ${c.name} and ALL their orders and payments? This cannot be undone.`} onConfirm={() => { deleteCustomer(c.id); toast(`${c.name} deleted`); nav('/customers') }}>
          Delete customer
        </ConfirmButton>
      </div>

      {editCustomer && <CustomerForm open initial={c} onClose={() => setEditCustomer(false)} />}
      {orderModal && <OrderForm open initial={orderModal.order} customerId={c.id} onClose={() => setOrderModal(null)} />}
      {payModal && <PaymentForm open initial={payModal.payment} customerId={c.id} orderId={payModal.orderId} onClose={() => setPayModal(null)} />}
    </>
  )
}
