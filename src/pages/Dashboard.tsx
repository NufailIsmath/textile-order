import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { OrderForm, PaymentForm } from '../components/forms'
import { Button, Card, EmptyState, LimitBadge, OrderStatusBadge, PageHeader, StatCard, Table, Td, Th, UsageMeter, cx } from '../components/ui'
import { agingFor, AGING_LABELS, round2, type AgingBucket } from '../lib/calc'
import { formatDate } from '../lib/dates'
import { useMoney, useStore } from '../lib/store'

export default function Dashboard() {
  const { summaries, data, asOf } = useStore()
  const money = useMoney()
  const nav = useNavigate()
  const [orderOpen, setOrderOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)

  const outstanding = round2(summaries.reduce((s, x) => s + Math.max(0, x.outstanding), 0))
  const overdue = round2(summaries.reduce((s, x) => s + x.overdueAmount, 0))
  const exceeded = summaries.filter((s) => s.limitStatus === 'exceeded')
  const warning = summaries.filter((s) => s.limitStatus === 'warning')
  const monthStart = asOf.slice(0, 8) + '01'
  const collectedThisMonth = round2(data.payments.filter((p) => p.date >= monthStart).reduce((s, p) => s + p.amount, 0))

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
    .sort((a, b) => (b.limitStatus === 'exceeded' ? 1 : 0) - (a.limitStatus === 'exceeded' ? 1 : 0) || b.usagePct - a.usagePct)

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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total outstanding" value={money(outstanding)} hint={`Across ${summaries.length} customers`} />
        <StatCard label="Overdue (past grace)" value={money(overdue)} tone={overdue > 0 ? 'red' : 'green'} hint={`${summaries.reduce((s, x) => s + x.overdueOrders, 0)} orders past due date`} />
        <StatCard label="Over limit" value={exceeded.length} tone={exceeded.length ? 'red' : 'green'} hint={`${warning.length} near limit (≥ ${data.settings.warningThreshold}%)`} />
        <StatCard label="Collected this month" value={money(collectedThisMonth)} tone="green" hint={`${data.payments.filter((p) => p.date >= monthStart).length} payments`} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Customers needing attention" actions={<Link to="/reports" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">Full report →</Link>} bodyClass="">
          {attention.length === 0 ? (
            <EmptyState title="All customers are within limits and on time" />
          ) : (
            <Table>
              <thead><tr><Th>Customer</Th><Th>Limit usage</Th><Th right>Outstanding</Th><Th right>Overdue</Th><Th>Status</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {attention.map((s) => (
                  <tr key={s.customer.id} onClick={() => nav(`/customers/${s.customer.id}`)} className={cx('cursor-pointer hover:bg-slate-50', s.limitStatus === 'exceeded' && 'bg-red-50/70 hover:bg-red-50')}>
                    <Td className={cx('font-medium', s.limitStatus === 'exceeded' ? 'text-red-700' : 'text-slate-900')}>{s.customer.name}</Td>
                    <Td><UsageMeter compact pct={s.usagePct} status={s.limitStatus} /></Td>
                    <Td right className={s.limitStatus === 'exceeded' ? 'font-semibold text-red-700' : ''}>{money(s.outstanding)}</Td>
                    <Td right className={s.overdueAmount > 0 ? 'text-red-600' : 'text-slate-400'}>{s.overdueAmount > 0 ? money(s.overdueAmount) : '—'}</Td>
                    <Td><LimitBadge status={s.limitStatus} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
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

      <Card className="mt-6" title="Most overdue orders" actions={<Link to="/orders?status=Overdue" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">All overdue →</Link>} bodyClass="">
        {overdueOrders.length === 0 ? (
          <EmptyState title="No overdue orders" />
        ) : (
          <Table>
            <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Due date</Th><Th right>Balance</Th><Th>Status</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {overdueOrders.map((o) => (
                <tr key={o.order.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/customers/${o.customer.id}`)}>
                  <Td className="font-medium">{o.order.orderNo}</Td>
                  <Td>{o.customer.name}</Td>
                  <Td>{formatDate(o.order.dueDate)}</Td>
                  <Td right className="font-medium text-red-600">{money(o.balance)}</Td>
                  <Td><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {orderOpen && <OrderForm open onClose={() => setOrderOpen(false)} />}
      {payOpen && <PaymentForm open onClose={() => setPayOpen(false)} />}
    </>
  )
}
