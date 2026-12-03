import { useState } from 'react'
import { Button, Card, EmptyState, GraceExceededBadge, Input, LimitBadge, OrderStatusBadge, PageHeader, StatusIcon, Table, Tabs, Td, Th, UsageMeter, cx, CardList, OrderNo, Amount } from '../components/ui'
import { agingFor, AGING_LABELS, round2, type AgingBucket, compareUsageDesc } from '../lib/calc'
import { downloadCSV } from '../lib/csv'
import { addDays, formatDate } from '../lib/dates'
import { memberName } from '../lib/scope'
import { useMoney, useStore } from '../lib/store'

type R = 'limits' | 'aging' | 'overdue' | 'collections'
const BUCKETS: AgingBucket[] = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90p']

export default function Reports() {
  const { summaries, data, asOf, scopedData, scope, me } = useStore()
  const money = useMoney()
  const [r, setR] = useState<R>('limits')
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [from, setFrom] = useState(addDays(asOf, -30))
  const [to, setTo] = useState(asOf)

  const titles: Record<R, string> = {
    limits: 'Customer limit & balance report',
    aging: 'Receivables aging report',
    overdue: 'Grace period exceeded report',
    collections: 'Payment collections report',
  }

  const limitRows = summaries.filter((s) => !onlyFlagged || s.limitStatus !== 'ok').sort((a, b) => compareUsageDesc(a.usagePct, b.usagePct))
  const agingRows = summaries.map((s) => ({ s, a: agingFor(s) })).filter(({ a }) => Object.values(a).some((v) => v > 0))
  const overdueRows = summaries.flatMap((s) => s.orders.filter((o) => o.status === 'Overdue').map((o) => ({ o, s }))).sort((a, b) => a.o.daysToDue - b.o.daysToDue)
  const collections = scopedData.payments.filter((p) => p.date >= from && p.date <= to).sort((a, b) => a.date.localeCompare(b.date))
  const cname = (id: string) => data.customers.find((c) => c.id === id)?.name ?? '—'
  const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0))
  const statusText = { ok: 'Within limit', warning: 'Near limit', exceeded: 'LIMIT EXCEEDED' }

  const exportCSV = () => {
    const d = asOf
    if (r === 'limits')
      downloadCSV(`limit-report-${d}.csv`, [
        ['Customer', 'Max limit', 'Grace days', 'Total purchases', 'Total paid', 'Outstanding', 'Usage %', 'Grace exceeded amount', 'Status'],
        ...limitRows.map((s) => [s.customer.name, s.customer.creditLimit, s.customer.gracePeriodDays, s.totalPurchases, s.totalPaid, s.outstanding, Number.isFinite(s.usagePct) ? Math.round(s.usagePct) : 'n/a', s.overdueAmount, statusText[s.limitStatus]]),
      ])
    if (r === 'aging')
      downloadCSV(`aging-report-${d}.csv`, [['Customer', ...BUCKETS.map((b) => AGING_LABELS[b]), 'Total'], ...agingRows.map(({ s, a }) => [s.customer.name, ...BUCKETS.map((b) => a[b]), sum(BUCKETS.map((b) => a[b]))])])
    if (r === 'overdue')
      downloadCSV(`overdue-report-${d}.csv`, [['Order', 'Customer', 'Order date', 'Due date', 'Days past grace', 'Total', 'Paid', 'Balance', 'Status'], ...overdueRows.map(({ o, s }) => [o.order.orderNo, s.customer.name, o.order.date, o.order.dueDate, -o.daysToDue, o.total, o.paid, o.balance, 'GRACE PERIOD EXCEEDED'])])
    if (r === 'collections')
      downloadCSV(`collections-${from}-to-${to}.csv`, [['Date', 'Customer', 'Method', 'Reference', 'Amount'], ...collections.map((p) => [p.date, cname(p.customerId), p.method, p.reference, p.amount])])
  }

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Generate, print or export to Excel (CSV)"
        actions={
          <>
            <Button variant="secondary" onClick={exportCSV}>Export CSV</Button>
            <Button variant="secondary" onClick={() => window.print()}>Print / PDF</Button>
          </>
        }
      />
      <div className="mb-4">
        <Tabs value={r} onChange={setR} tabs={[{ id: 'limits', label: 'Limits & balances' }, { id: 'aging', label: 'Aging' }, { id: 'overdue', label: `Grace period exceeded (${overdueRows.length})` }, { id: 'collections', label: 'Collections' }]} />
      </div>

      <Card
        title={
          <span>
            {titles[r]}
            <span className="ml-2 font-normal text-slate-500">· {data.settings.businessName}{scope !== 'all' && ` · ${scope === 'mine' ? 'My customers' : scope === 'unassigned' ? 'Unassigned customers' : `${memberName(scope.slice(7), me)}'s customers`}`} · {r === 'collections' ? `${formatDate(from)} – ${formatDate(to)}` : `as of ${formatDate(asOf)}`}</span>
          </span>
        }
        actions={
          r === 'limits' ? (
            <label className="no-print flex cursor-pointer items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
              Only near / over limit
            </label>
          ) : r === 'collections' ? (
            <div className="no-print flex flex-wrap items-center gap-2 text-sm">
              <Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className="!w-auto !py-1" />
              <span className="text-slate-400">to</span>
              <Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className="!w-auto !py-1" />
            </div>
          ) : null
        }
        bodyClass=""
      >
        {r === 'limits' && (
          <>
            <div className="flex flex-wrap gap-4 border-b border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><StatusIcon status="exceeded" className="h-4 w-4 text-red-600" /> Reached / exceeded maximum limit</span>
              <span className="flex items-center gap-1.5"><StatusIcon status="warning" className="h-4 w-4 text-amber-500" /> Near limit (≥ {data.settings.warningThreshold}%)</span>
              <span>Limit basis: <strong>{data.settings.limitBasis === 'outstanding' ? 'Outstanding balance' : 'Total purchases'}</strong></span>
            </div>
            {limitRows.length === 0 ? <EmptyState title="No customers to show" /> : (
              <>
              <CardList>
                {limitRows.map((s) => {
                  const red = s.limitStatus === 'exceeded'
                  return (
                    <li key={s.customer.id} data-testid="report-card" data-limit-status={s.limitStatus} className={cx('border-l-4 px-4 py-3', red ? 'border-l-red-600 bg-red-50' : s.limitStatus === 'warning' ? 'border-l-amber-400' : 'border-l-transparent')}>
                      <div className="flex items-start justify-between gap-3">
                        <p className={cx('flex min-w-0 items-center gap-1.5 font-semibold', red ? 'text-red-700' : 'text-slate-900')}>{red && <StatusIcon status="exceeded" className="h-4 w-4 shrink-0" />}<span className="truncate">{s.customer.name}</span></p>
                        <p className={cx('tabular shrink-0 font-semibold', red ? 'text-red-700' : 'text-slate-900')}><Amount compact value={money(s.outstanding)} /></p>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1"><LimitBadge status={s.limitStatus} /><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /></div>
                      <div className="mt-2"><UsageMeter pct={s.usagePct} status={s.limitStatus} /></div>
                      <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div className="min-w-0"><dt className="text-slate-500">Limit</dt><dd className="tabular font-medium"><Amount value=<Amount compact value={money(s.customer.creditLimit)} /> /></dd></div>
                        <div className="min-w-0"><dt className="text-slate-500">Paid</dt><dd className="tabular font-medium text-emerald-700"><Amount value=<Amount compact value={money(s.totalPaid)} /> /></dd></div>
                        <div className="min-w-0"><dt className="text-slate-500">Past grace</dt><dd className={cx('tabular font-medium', s.overdueAmount > 0 ? 'text-red-700' : 'text-slate-400')}>{s.overdueAmount > 0 ? <Amount value=<Amount compact value={money(s.overdueAmount)} /> /> : '—'}</dd></div>
                      </dl>
                    </li>
                  )
                })}
              </CardList>
              <div className="hidden md:block">
              <Table>
                <thead><tr><Th>Customer</Th><Th>Status</Th><Th right>Max limit</Th><Th right>Grace</Th><Th right>Purchases</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Usage</Th><Th right>Grace exceeded</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {limitRows.map((s) => {
                    const red = s.limitStatus === 'exceeded'
                    return (
                      <tr key={s.customer.id} data-testid="report-row" data-limit-status={s.limitStatus} className={cx(red ? 'row-exceeded bg-red-100/70 text-red-900' : s.limitStatus === 'warning' && 'row-warning bg-amber-50')}>
                        <Td className={cx('font-medium', red && 'text-red-700')}><span className="flex items-center gap-1.5">{red && <StatusIcon status="exceeded" className="h-4 w-4" />}{s.customer.name}</span></Td>
                        <Td><div className="flex flex-wrap gap-1"><LimitBadge status={s.limitStatus} /><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /></div></Td>
                        <Td right>{money(s.customer.creditLimit)}</Td>
                        <Td right>{s.customer.gracePeriodDays}d</Td>
                        <Td right>{money(s.totalPurchases)}</Td>
                        <Td right>{money(s.totalPaid)}</Td>
                        <Td right className={cx('font-semibold', red && 'text-red-700')}>{money(s.outstanding)}</Td>
                        <Td><UsageMeter compact pct={s.usagePct} status={s.limitStatus} /></Td>
                        <Td right className={s.overdueAmount > 0 ? 'text-red-600' : 'text-slate-400'}>{s.overdueAmount > 0 ? money(s.overdueAmount) : '—'}</Td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold">
                  <tr>
                    <Td>Total ({limitRows.length})</Td>
                    <Td className="text-red-700">{limitRows.filter((s) => s.limitStatus === 'exceeded').length} over limit</Td>
                    <Td right>{money(sum(limitRows.map((s) => s.customer.creditLimit)))}</Td>
                    <Td />
                    <Td right>{money(sum(limitRows.map((s) => s.totalPurchases)))}</Td>
                    <Td right>{money(sum(limitRows.map((s) => s.totalPaid)))}</Td>
                    <Td right>{money(sum(limitRows.map((s) => Math.max(0, s.outstanding))))}</Td>
                    <Td />
                    <Td right className="text-red-600">{money(sum(limitRows.map((s) => s.overdueAmount)))}</Td>
                  </tr>
                </tfoot>
              </Table>
              </div>
              </>
            )}
          </>
        )}

        {r === 'aging' &&
          (agingRows.length === 0 ? <EmptyState title="No outstanding balances" /> : (
            <>
            <CardList>
              {agingRows.map(({ s, a }) => (
                <li key={s.customer.id} className={cx('px-4 py-3', s.limitStatus === 'exceeded' && 'bg-red-50')}>
                  <div className="flex justify-between gap-3">
                    <p className={cx('truncate font-semibold', s.limitStatus === 'exceeded' ? 'text-red-700' : 'text-slate-900')}>{s.customer.name}</p>
                    <p className="tabular shrink-0 font-semibold"><Amount compact value={money(sum(BUCKETS.map((b) => a[b])))} /></p>
                  </div>
                  <dl className="mt-2 space-y-1 text-xs">
                    {BUCKETS.filter((b) => a[b] > 0).map((b) => (
                      <div key={b} className="flex justify-between"><dt className="text-slate-500">{AGING_LABELS[b]}</dt><dd className={cx('tabular font-medium', b !== 'current' && 'text-red-700')}><Amount compact value={money(a[b])} /></dd></div>
                    ))}
                  </dl>
                </li>
              ))}
            </CardList>
            <div className="hidden md:block">
            <Table>
              <thead><tr><Th>Customer</Th>{BUCKETS.map((b) => <Th key={b} right>{AGING_LABELS[b]}</Th>)}<Th right>Total</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {agingRows.map(({ s, a }) => (
                  <tr key={s.customer.id} className={cx(s.limitStatus === 'exceeded' && 'row-exceeded bg-red-50')}>
                    <Td className={cx('font-medium', s.limitStatus === 'exceeded' && 'text-red-700')}>{s.customer.name}</Td>
                    {BUCKETS.map((b) => <Td key={b} right className={cx(a[b] === 0 ? 'text-slate-300' : b !== 'current' && 'text-red-600')}>{a[b] ? money(a[b]) : '—'}</Td>)}
                    <Td right className="font-semibold">{money(sum(BUCKETS.map((b) => a[b])))}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-semibold">
                <tr><Td>Total</Td>{BUCKETS.map((b) => <Td key={b} right>{money(sum(agingRows.map(({ a }) => a[b])))}</Td>)}<Td right>{money(sum(agingRows.flatMap(({ a }) => BUCKETS.map((b) => a[b]))))}</Td></tr>
              </tfoot>
            </Table>
            </div>
            </>
          ))}

        {r === 'overdue' &&
          (overdueRows.length === 0 ? <EmptyState title="No orders past their grace period" body="Every order is either paid or still inside its grace period." /> : (
            <>
            <CardList>
              {overdueRows.map(({ o, s }) => (
                <li key={o.order.id} className="border-l-4 border-l-red-600 bg-red-50/60 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900"><OrderNo orderNo={o.order.orderNo} /></p>
                      <p className={cx('truncate text-sm', s.limitStatus === 'exceeded' ? 'font-medium text-red-700' : 'text-slate-600')}>{s.customer.name}</p>
                    </div>
                    <p className="tabular shrink-0 font-semibold text-red-700"><Amount compact value={money(o.balance)} /></p>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <OrderStatusBadge status={o.status} daysToDue={o.daysToDue} />
                    <span className="text-xs text-red-700">Due {formatDate(o.order.dueDate)}</span>
                  </div>
                </li>
              ))}
            </CardList>
            <div className="hidden md:block">
            <Table>
              <thead><tr><Th>Order</Th><Th>Customer</Th><Th>Order date</Th><Th>Due date</Th><Th right>Grace</Th><Th right>Total</Th><Th right>Paid</Th><Th right>Balance</Th><Th>Status</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {overdueRows.map(({ o, s }) => (
                  <tr key={o.order.id}>
                    <Td className="font-medium"><OrderNo orderNo={o.order.orderNo} /></Td>
                    <Td className={cx(s.limitStatus === 'exceeded' && 'font-medium text-red-700')}>{s.customer.name}</Td>
                    <Td>{formatDate(o.order.date)}</Td>
                    <Td className="text-red-600">{formatDate(o.order.dueDate)}</Td>
                    <Td right>{s.customer.gracePeriodDays}d</Td>
                    <Td right>{money(o.total)}</Td>
                    <Td right>{money(o.paid)}</Td>
                    <Td right className="font-semibold text-red-600">{money(o.balance)}</Td>
                    <Td><OrderStatusBadge status={o.status} daysToDue={o.daysToDue} /></Td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-semibold"><tr><Td colSpan={7}>Total past grace period</Td><Td right className="text-red-600">{money(sum(overdueRows.map(({ o }) => o.balance)))}</Td><Td /></tr></tfoot>
            </Table>
            </div>
            </>
          ))}

        {r === 'collections' &&
          (collections.length === 0 ? <EmptyState title="No payments in this period" /> : (
            <>
              <div className="grid grid-cols-2 gap-4 border-b border-slate-100 px-5 py-4 sm:grid-cols-4">
                {(['Cash', 'Bank transfer', 'Cheque', 'Card'] as const).map((m) => (
                  <div key={m}><p className="text-xs text-slate-500">{m}</p><p className="tabular font-semibold">{money(sum(collections.filter((p) => p.method === m).map((p) => p.amount)))}</p></div>
                ))}
              </div>
              <>
              <CardList>
                {collections.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{cname(p.customerId)}</p>
                      <p className="text-xs text-slate-500">{formatDate(p.date)} · {p.method}{p.reference && ` · ${p.reference}`}</p>
                    </div>
                    <p className="tabular shrink-0 font-semibold text-emerald-700"><Amount compact value={money(p.amount)} /></p>
                  </li>
                ))}
              </CardList>
              <div className="hidden md:block">
              <Table>
                <thead><tr><Th>Date</Th><Th>Customer</Th><Th>Method</Th><Th>Reference</Th><Th right>Amount</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {collections.map((p) => (
                    <tr key={p.id}><Td>{formatDate(p.date)}</Td><Td>{cname(p.customerId)}</Td><Td>{p.method}</Td><Td className="text-slate-500">{p.reference || '—'}</Td><Td right className="font-medium text-emerald-700">{money(p.amount)}</Td></tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold"><tr><Td colSpan={4}>Total collected ({collections.length})</Td><Td right className="text-emerald-700">{money(sum(collections.map((p) => p.amount)))}</Td></tr></tfoot>
              </Table>
              </div>
              </>
            </>
          ))}
      </Card>
    </>
  )
}
