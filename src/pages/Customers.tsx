import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CustomerForm } from '../components/forms'
import { Button, Card, EmptyState, Input, LimitBadge, PageHeader, Select, Table, Td, Th, UsageMeter, cx } from '../components/ui'
import { formatDate } from '../lib/dates'
import { useMoney, useStore } from '../lib/store'

type Filter = 'all' | 'exceeded' | 'warning' | 'overdue'
type Sort = 'name' | 'usage' | 'outstanding' | 'overdue'

export default function Customers() {
  const { summaries, data } = useStore()
  const money = useMoney()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('name')
  const [open, setOpen] = useState(false)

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
      sort === 'usage' ? b.usagePct - a.usagePct : sort === 'outstanding' ? b.outstanding - a.outstanding : sort === 'overdue' ? b.overdueAmount - a.overdueAmount : a.customer.name.localeCompare(b.customer.name),
    )

  return (
    <>
      <PageHeader title="Customers" subtitle={`${summaries.length} customers · limit compared against ${data.settings.limitBasis === 'outstanding' ? 'outstanding balance' : 'total purchases'}`} actions={<Button onClick={() => setOpen(true)}>+ New customer</Button>} />
      <Card bodyClass="">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <Input type="search" placeholder="Search name, contact, phone…" value={q} onChange={(e) => setQ(e.target.value)} className="!w-full sm:!w-72" aria-label="Search customers" />
          <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="!w-auto" aria-label="Filter">
            <option value="all">All customers</option>
            <option value="exceeded">Limit exceeded</option>
            <option value="warning">Near limit</option>
            <option value="overdue">Has overdue payments</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="!w-auto" aria-label="Sort">
            <option value="name">Sort: Name</option>
            <option value="usage">Sort: Limit usage</option>
            <option value="outstanding">Sort: Outstanding</option>
            <option value="overdue">Sort: Overdue amount</option>
          </Select>
        </div>
        {rows.length === 0 ? (
          <EmptyState title={summaries.length ? 'No customers match' : 'No customers yet'} body={summaries.length ? 'Try a different search or filter.' : 'Create a customer to start tracking orders and payments.'} action={!summaries.length && <Button onClick={() => setOpen(true)}>+ New customer</Button>} />
        ) : (
          <Table>
            <thead>
              <tr><Th>Customer</Th><Th right>Max limit</Th><Th right>Grace</Th><Th right>Purchases</Th><Th right>Paid</Th><Th right>Outstanding</Th><Th>Limit usage</Th><Th right>Overdue</Th><Th>Last payment</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => {
                const red = s.limitStatus === 'exceeded'
                return (
                  <tr key={s.customer.id} data-testid="customer-row" data-limit-status={s.limitStatus} onClick={() => nav(`/customers/${s.customer.id}`)} className={cx('cursor-pointer transition-colors', red ? 'row-exceeded bg-red-50 hover:bg-red-100/70' : 'hover:bg-slate-50')}>
                    <Td>
                      <div className={cx('font-medium', red ? 'text-red-700' : 'text-slate-900')}>{s.customer.name}</div>
                      <div className="text-xs text-slate-500">{s.customer.contactPerson || s.customer.phone}</div>
                    </Td>
                    <Td right>{money(s.customer.creditLimit)}</Td>
                    <Td right>{s.customer.gracePeriodDays}d</Td>
                    <Td right>{money(s.totalPurchases)}</Td>
                    <Td right className="text-emerald-700">{money(s.totalPaid)}</Td>
                    <Td right className={cx('font-semibold', red ? 'text-red-700' : s.outstanding < 0 ? 'text-emerald-700' : 'text-slate-900')}>{money(s.outstanding)}</Td>
                    <Td><div className="flex items-center gap-2"><UsageMeter compact pct={s.usagePct} status={s.limitStatus} />{s.limitStatus !== 'ok' && <LimitBadge status={s.limitStatus} />}</div></Td>
                    <Td right className={s.overdueAmount > 0 ? 'font-medium text-red-600' : 'text-slate-400'}>{s.overdueAmount > 0 ? `${money(s.overdueAmount)}` : '—'}</Td>
                    <Td className="text-slate-500">{s.lastPaymentDate ? formatDate(s.lastPaymentDate) : 'Never'}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {open && <CustomerForm open onClose={() => setOpen(false)} onSaved={(c) => nav(`/customers/${c.id}`)} />}
    </>
  )
}
