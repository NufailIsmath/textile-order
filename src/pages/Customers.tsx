import { useEffect, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CustomerForm } from '../components/forms'
import { Button, Card, EmptyState, GraceExceededBadge, Input, LimitBadge, PageHeader, Select, StatusIcon, Table, Td, Th, UsageMeter, cx, ConfirmButton, Amount } from '../components/ui'
import { formatDate } from '../lib/dates'
import { compareUsageDesc } from '../lib/calc'
import { memberName } from '../lib/scope'
import { useMoney, useStore } from '../lib/store'

type Filter = 'all' | 'exceeded' | 'warning' | 'overdue'
type Sort = 'name' | 'usage' | 'outstanding' | 'overdue'

export default function Customers() {
  const { summaries, data, mode, scope, setScope, me, allSummaries, upsertCustomer } = useStore()
  const isCloud = mode === 'cloud'
  const unassigned = isCloud ? allSummaries.filter((x) => !x.customer.managedBy) : []
  const managerChip = (email?: string) =>
    isCloud && scope !== 'mine' ? (
      <span data-testid="managed-by" className={cx('ml-1 inline-flex rounded px-1.5 py-px text-[10px] font-semibold', email ? (email === me ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600') : 'bg-amber-50 text-amber-700')}>{memberName(email, me)}</span>
    ) : null
  const money = useMoney()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('name')
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(() => params.get('new') === '1')
  useEffect(() => {
    if (params.get('new') === '1') {
      setOpen(true)
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const rows = summaries
    .filter((s) => {
      const t = q.trim().toLowerCase()
      if (t && ![s.customer.name, s.customer.contactPerson, s.customer.phone, s.customer.email].some((v) => v.toLowerCase().includes(t))) return false
      if (filter === 'exceeded') return s.limitStatus === 'exceeded'
      if (filter === 'warning') return s.limitStatus === 'warning'
      if (filter === 'overdue') return s.overdueOrders > 0
      return true
    })
    .sort((a, b) =>
      sort === 'usage' ? compareUsageDesc(a.usagePct, b.usagePct) : sort === 'outstanding' ? b.outstanding - a.outstanding : sort === 'overdue' ? b.overdueAmount - a.overdueAmount : a.customer.name.localeCompare(b.customer.name),
    )

  const counts = {
    all: summaries.length,
    exceeded: summaries.filter((s) => s.limitStatus === 'exceeded').length,
    warning: summaries.filter((s) => s.limitStatus === 'warning').length,
    overdue: summaries.filter((s) => s.overdueOrders > 0).length,
  }
  const chips: { id: Filter; label: string; tone: string; active: string }[] = [
    { id: 'all', label: 'All', tone: 'text-slate-700 ring-slate-300 hover:bg-slate-50', active: 'bg-slate-900 text-white ring-slate-900' },
    { id: 'exceeded', label: 'Over limit', tone: 'text-red-700 ring-red-300 hover:bg-red-50', active: 'bg-red-600 text-white ring-red-600' },
    { id: 'warning', label: 'Near limit', tone: 'text-amber-800 ring-amber-300 hover:bg-amber-50', active: 'bg-amber-500 text-white ring-amber-500' },
    { id: 'overdue', label: 'Grace exceeded', tone: 'text-red-700 ring-red-200 hover:bg-red-50', active: 'bg-red-700 text-white ring-red-700' },
  ]
  const open_ = (id: string) => nav(`/customers/${id}`)
  const onKey = (id: string) => (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open_(id))

  return (
    <>
      <PageHeader title="Customers" subtitle={`${summaries.length} customers · limit compared against ${data.settings.limitBasis === 'outstanding' ? 'outstanding balance' : 'total purchases'}`} actions={<Button onClick={() => setOpen(true)}>+ New customer</Button>} />
      {isCloud && unassigned.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200" data-testid="unassigned-banner">
          <p><strong>{unassigned.length} customer{unassigned.length === 1 ? ' is' : 's are'} not assigned to anyone.</strong> They only appear under “All customers”.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setScope('unassigned')}>Review</Button>
            <ConfirmButton size="sm" message={`Assign all ${unassigned.length} unassigned customers to you?`} onConfirm={() => unassigned.forEach((x) => upsertCustomer({ ...x.customer, managedBy: me }))}>Assign all to me</ConfirmButton>
          </div>
        </div>
      )}
      <Card bodyClass="">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <Input type="search" placeholder="Search name, contact, phone…" value={q} onChange={(e) => setQ(e.target.value)} className="!w-full sm:!w-72" aria-label="Search customers" />
          <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="min-w-0 flex-1 sm:!w-auto sm:flex-none" aria-label="Filter">
            <option value="all">Any status</option>
            <option value="exceeded">Limit exceeded</option>
            <option value="warning">Near limit</option>
            <option value="overdue">Grace period exceeded</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-w-0 flex-1 sm:!w-auto sm:flex-none" aria-label="Sort">
            <option value="name">Sort: Name</option>
            <option value="usage">Sort: Limit usage</option>
            <option value="outstanding">Sort: Outstanding</option>
            <option value="overdue">Sort: Grace exceeded amount</option>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-2.5" role="group" aria-label="Quick filters">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600', filter === c.id ? c.active : cx('bg-white', c.tone))}
            >
              {c.id === 'exceeded' && <StatusIcon status="exceeded" />}
              {c.id === 'warning' && <StatusIcon status="warning" />}
              {c.label}
              <span className={cx('tabular rounded-full px-1.5 text-[11px]', filter === c.id ? 'bg-white/20' : 'bg-slate-100 text-slate-700')}>{counts[c.id]}</span>
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <EmptyState title={summaries.length ? 'No customers match' : scope !== 'all' && allSummaries.length ? 'No customers in this view' : 'No customers yet'} body={summaries.length ? 'Try a different search or filter.' : 'Create a customer to start tracking orders and payments.'} action={!summaries.length && (scope !== 'all' && allSummaries.length ? <div className="flex gap-2"><Button variant="secondary" onClick={() => setScope('all')}>Show all customers</Button><Button onClick={() => setOpen(true)}>+ New customer</Button></div> : <Button onClick={() => setOpen(true)}>+ New customer</Button>)} />
        ) : (
          <>
          {/* Phone: one card per customer, most important numbers first */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {rows.map((s) => {
              const red = s.limitStatus === 'exceeded'
              return (
                <li
                  key={s.customer.id}
                  data-testid="customer-card"
                  data-limit-status={s.limitStatus}
                  role="link"
                  tabIndex={0}
                  onClick={() => open_(s.customer.id)}
                  onKeyDown={onKey(s.customer.id)}
                  className={cx('row-link block cursor-pointer px-4 py-3.5 active:bg-slate-100', red ? 'border-l-4 border-l-red-600 bg-red-50' : s.limitStatus === 'warning' ? 'border-l-4 border-l-amber-400' : 'border-l-4 border-l-transparent')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={cx('flex items-center gap-1.5 truncate font-semibold', red ? 'text-red-700' : 'text-slate-900')}>
                        {red && <StatusIcon status="exceeded" className="h-4 w-4" />}
                        {s.customer.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">{s.customer.contactPerson || s.customer.phone || 'No contact'} · {s.customer.gracePeriodDays}d grace{managerChip(s.customer.managedBy)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cx('tabular font-semibold', red ? 'text-red-700' : s.outstanding < 0 ? 'text-emerald-700' : 'text-slate-900')}><Amount compact value={money(s.outstanding)} /></p>
                      <p className="text-[11px] text-slate-500">{s.outstanding < 0 ? 'advance' : 'outstanding'}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex-1"><UsageMeter pct={s.usagePct} status={s.limitStatus} /></div>
                    <span className="tabular text-xs text-slate-500">of <Amount compact value={money(s.customer.creditLimit)} /></span>
                  </div>
                  {(s.limitStatus !== 'ok' || s.overdueAmount > 0) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      {s.limitStatus !== 'ok' && <LimitBadge status={s.limitStatus} />}
                      {red && s.availableCredit < 0 && <span className="font-medium text-red-700">over by <Amount compact value={money(-s.availableCredit)} /></span>}
                      {s.overdueAmount > 0 && <><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /><span className="font-medium text-red-700"><Amount compact value={money(s.overdueAmount)} /> unpaid</span></>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="hidden md:block">
          <Table>
            <thead>
              <tr><Th>Customer</Th><Th right>Limit · grace</Th><Th right>Purchases</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Limit usage</Th><Th>Grace period</Th><Th>Last payment</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => {
                const red = s.limitStatus === 'exceeded'
                return (
                  <tr key={s.customer.id} data-testid="customer-row" data-limit-status={s.limitStatus} tabIndex={0} onClick={() => open_(s.customer.id)} onKeyDown={onKey(s.customer.id)} className={cx('row-link cursor-pointer transition-colors', red ? 'row-exceeded bg-red-50 hover:bg-red-100/70' : s.limitStatus === 'warning' ? 'row-warning hover:bg-slate-50' : 'hover:bg-slate-50')}>
                    <Td>
                      <div className={cx('flex items-center gap-1.5 font-medium', red ? 'text-red-700' : 'text-slate-900')}>{red && <StatusIcon status="exceeded" className="h-4 w-4" />}{s.customer.name}</div>
                      <div className={cx('text-xs', red ? 'font-medium text-red-700' : 'text-slate-500')}>{red && s.availableCredit < 0 ? `Over limit by ${money(-s.availableCredit)}` : s.customer.contactPerson || s.customer.phone}{managerChip(s.customer.managedBy)}</div>
                    </Td>
                    <Td right><div>{money(s.customer.creditLimit)}</div><div className="text-xs text-slate-500">{s.customer.gracePeriodDays}-day grace</div></Td>
                    <Td right>{money(s.totalPurchases)}</Td>
                    <Td right className="text-emerald-700">{money(s.totalPaid)}</Td>
                    <Td right className={cx('font-semibold', red ? 'text-red-700' : s.outstanding < 0 ? 'text-emerald-700' : 'text-slate-900')}>{money(s.outstanding)}</Td>
                    <Td><div className="flex flex-col items-start gap-1"><UsageMeter compact pct={s.usagePct} status={s.limitStatus} />{s.limitStatus !== 'ok' && <LimitBadge status={s.limitStatus} />}</div></Td>
                    <Td>{s.overdueOrders > 0 ? <div className="flex flex-col items-start gap-0.5"><GraceExceededBadge orders={s.overdueOrders} days={s.oldestOverdueDays} /><span className="tabular text-xs font-medium text-red-700">{money(s.overdueAmount)} · {s.oldestOverdueDays}d late</span></div> : <span className="text-xs text-emerald-700">On time</span>}</Td>
                    <Td className="text-slate-500">{s.lastPaymentDate ? formatDate(s.lastPaymentDate) : 'Never'}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          </div>
          </>
        )}
      </Card>
      {open && <CustomerForm open onClose={() => setOpen(false)} onSaved={(c) => nav(`/customers/${c.id}`)} />}
    </>
  )
}
