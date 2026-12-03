import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { OrderForm, PaymentForm } from '../components/forms'
import { Button, Card, EmptyState, GraceExceededBadge, LimitBadge, OrderStatusBadge, PageHeader, StatCard, StatusIcon, Table, Td, Th, UsageMeter, cx, OrderNo, Amount } from '../components/ui'
import { agingFor, AGING_LABELS, round2, type AgingBucket, compareUsageDesc } from '../lib/calc'
import { formatDate } from '../lib/dates'
import { useMoney, useStore } from '../lib/store'

export default function Dashboard() {
  const { summaries, data, asOf, scopedData, scope, setScope } = useStore()
  const money = useMoney()
  const nav = useNavigate()
  const [orderOpen, setOrderOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)

  const outstanding = round2(summaries.reduce((s, x) => s + Math.max(0, x.outstanding), 0))
  const overdue = round2(summaries.reduce((s, x) => s + x.overdueAmount, 0))
  const exceeded = summaries.filter((s) => s.limitStatus === 'exceeded')
  const warning = summaries.filter((s) => s.limitStatus === 'warning')
  const monthStart = asOf.slice(0, 8) + '01'
  const collectedThisMonth = round2(scopedData.payments.filter((p) => p.date >= monthStart && p.date <= asOf).reduce((s, p) => s + p.amount, 0))

  const aging = summaries.reduce<Record<AgingBucket, number>>(
    (acc, s) => {
      const a = agingFor(s)
      ;(Object.keys(acc) as AgingBucket[]).forEach((k) => (acc[k] = round2(acc[k] + a[k])))
      return acc
    },
    { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 },
  )
  const agingMax = Math.max(1, ...Object.values(aging))

  const attention = [...summaries]
    .filter((s) => s.limitStatus !== 'ok' || s.overdueOrders > 0)
    .sort((a, b) => (b.limitStatus === 'exceeded' ? 1 : 0) - (a.limitStatus === 'exceeded' ? 1 : 0) || b.overdueOrders - a.overdueOrders || compareUsageDesc(a.usagePct, b.usagePct))

  const overdueOrders = summaries
    .flatMap((s) => s.orders.filter((o) => o.status === 'Overdue').map((o) => ({ ...o, customer: s.customer })))
    .sort((a, b) => a.daysToDue - b.daysToDue)
    .slice(0, 6)

  if (data.customers.length === 0)
    return (
      <>
        <PageHeader title="Dashboard" />
        <Card><EmptyState title="Welcome! Add your first customer" body="Set each customer's maximum purchase limit and grace period, then record orders and payments." action={<Link to="/customers"><Button>Go to customers</Button></Link>} /></Card>
      </>
    )

  if (summaries.length === 0 && scope !== 'all')
    return (
      <>
        <PageHeader title="Dashboard" />
        <Card>
          <EmptyState
            title={scope === 'mine' ? 'No customers are assigned to you yet' : 'No customers in this view'}
            body="New customers you create are assigned to you automatically. You can also take over existing customers from the Customers page."
            action={<Button onClick={() => setScope('all')}>Show all customers</Button>}
          />
        </Card>
      </>
    )

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`Overview as of ${formatDate(asOf)}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(true)}>Record payment</Button>
            <Button onClick={() => setOrderOpen(true)}>+ New order</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total outstanding" value={money(outstanding)} hint={`Across ${summaries.length} customers`} />
        <StatCard label="Grace period exceeded" value={money(overdue)} tone={overdue > 0 ? 'red' : 'green'} hint={`${summaries.reduce((s, x) => s + x.overdueOrders, 0)} orders past due date`} />
        <StatCard label="Over limit" value={exceeded.length} tone={exceeded.length ? 'red' : 'green'} hint={`${warning.length} near limit (≥ ${data.settings.warningThreshold}%)`} />
        <StatCard label="Collected this month" value={money(collectedThisMonth)} tone="green" hint={`${scopedData.payments.filter((p) => p.date >= monthStart && p.date <= asOf).length} payments`} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Customers needing attention" actions={<Link to="/reports" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">Full report →</Link>} bodyClass="">
          {attention.length === 0 ? (
            <EmptyState title="All customers are within limits and on time" />
          ) : (
            <>
            <ul className="divide-y divide-slate-100 md:hidden">
              {attention.map((s) => {
                const red = s.limitStatus === 'exceeded'
                return (
                  <li key={s.customer.id}>
                    <Link to={`/customers/${s.customer.id}`} className={cx('row-link block border-l-4 px-4 py-3', red ? 'border-l-red-600 bg-red-50' : s.limitStatus === 'warning' ? 'border-l-amber-400' : 'border-l-transparent')}>
                      <div className="flex items-start justify-between gap-3">
                        <span className={cx('flex min-w-0 items-center gap-1.5 font-semibold', red ? 'text-red-700' : 'text-slate-900')}>
                          {red && <StatusIcon status="exceeded" className="h-4 w-4 shrink-0" />}
                          <span className="truncate">{s.customer.name}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cx('block tabular text-sm font-semibold', red ? 'text-red-700' : 'text-slate-900')}><Amount compact value={money(s.outstanding)} /></span>
                          <span className="block text-[11px] text-slate-500">outstanding</span>
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1"><LimitBadge status={s.limitStatus} /><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /></div>
                      <div className="mt-2"><UsageMeter pct={s.usagePct} status={s.limitStatus} /></div>
                      {s.overdueAmount > 0 && (
                        <p className="mt-1.5 text-xs font-medium text-red-700">
                          <Amount compact value={money(s.overdueAmount)} /> unpaid past grace period · oldest {s.oldestOverdueDays}d late
                        </p>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
            <div className="hidden md:block">
            <Table>
              <thead><tr><Th>Customer</Th><Th>Limit usage</Th><Th right>Outstanding</Th><Th>Status</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {attention.map((s) => (
                  <tr key={s.customer.id} tabIndex={0} onClick={() => nav(`/customers/${s.customer.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/customers/${s.customer.id}`)} className={cx('row-link cursor-pointer hover:bg-slate-50', s.limitStatus === 'exceeded' ? 'row-red' : s.limitStatus === 'warning' && 'row-warning')}>
                    <Td className={cx('font-medium', s.limitStatus === 'exceeded' ? 'text-red-700' : 'text-slate-900')}><span className="flex items-center gap-1.5">{s.limitStatus === 'exceeded' && <StatusIcon status="exceeded" className="h-4 w-4" />}{s.customer.name}</span></Td>
                    <Td><UsageMeter compact pct={s.usagePct} status={s.limitStatus} /></Td>
                    <Td right className={s.limitStatus === 'exceeded' ? 'font-semibold text-red-700' : ''}>{money(s.outstanding)}</Td>
                    <Td>
                      <div className="flex flex-col items-start gap-1">
                        <LimitBadge status={s.limitStatus} />
                        {s.overdueOrders > 0 && (
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} />
                            <span className="tabular text-xs font-medium text-red-700">{money(s.overdueAmount)} · {s.oldestOverdueDays}d late</span>
                          </span>
                        )}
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

        <Card title="Receivables aging">
          <div className="space-y-3">
            {(Object.keys(aging) as AgingBucket[]).map((k) => (
              <div key={k}>
                <div className="mb-1 flex justify-between text-xs"><span className="text-slate-600">{AGING_LABELS[k]}</span><span className="tabular font-medium">{money(aging[k])}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={cx('h-full rounded-full', k === 'current' ? 'bg-emerald-500' : k === 'd1_30' ? 'bg-amber-400' : k === 'd31_60' ? 'bg-orange-500' : 'bg-red-600')} style={{ width: `${(aging[k] / agingMax) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-6" title="Grace period exceeded — oldest first" actions={<Link to="/orders?status=Overdue" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">All overdue →</Link>} bodyClass="">
        {overdueOrders.length === 0 ? (
          <EmptyState title="No orders past their grace period" body="Every order is either paid or still inside its grace period." />
        ) : (
          <>
          <ul className="divide-y divide-slate-100 md:hidden">
            {overdueOrders.map((o) => (
              <li key={o.order.id}>
                <Link to={`/customers/${o.customer.id}`} className="row-link flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{o.customer.name}</p>
                    <p className="text-xs text-slate-500">{o.order.orderNo} · due {formatDate(o.order.dueDate)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular font-semibold text-red-700"><Amount compact value={money(o.balance)} /></p>
                    <p className="text-xs font-medium text-red-700">{-o.daysToDue} days late</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
          <Table>
            <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Due date</Th><Th right>Balance</Th><Th>Status</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {overdueOrders.map((o) => (
                <tr key={o.order.id} tabIndex={0} className="row-link cursor-pointer hover:bg-slate-50" onClick={() => nav(`/customers/${o.customer.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/customers/${o.customer.id}`)}>
                  <Td className="font-medium"><OrderNo orderNo={o.order.orderNo} /></Td>
                  <Td>{o.customer.name}</Td>
                  <Td>{formatDate(o.order.dueDate)}</Td>
                  <Td right className="font-medium text-red-600">{money(o.balance)}</Td>
                  <Td><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          </div>
          </>
        )}
      </Card>

      {orderOpen && <OrderForm open onClose={() => setOrderOpen(false)} />}
      {payOpen && <PaymentForm open onClose={() => setPayOpen(false)} />}
    </>
  )
}
