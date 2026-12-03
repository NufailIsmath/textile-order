import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PaymentForm } from '../components/forms'
import { Button, Card, ConfirmButton, EmptyState, Input, PageHeader, Select, Table, Td, Th, useToast, CardList, Amount } from '../components/ui'
import { round2, unallocated } from '../lib/calc'
import { formatDate } from '../lib/dates'
import { useMoney, useStore } from '../lib/store'
import { PAYMENT_METHODS, type Payment } from '../lib/types'

export default function Payments() {
  const { data, scopedData, deletePayment } = useStore()
  const money = useMoney()
  const toast = useToast()
  const [customer, setCustomer] = useState('')
  const [method, setMethod] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [modal, setModal] = useState<{ payment?: Payment } | null>(null)
  const cname = (id: string) => data.customers.find((c) => c.id === id)?.name ?? '—'
  const ono = (id: string) => data.orders.find((o) => o.id === id)?.orderNo ?? 'deleted'

  const rows = scopedData.payments
    .filter((p) => (!customer || p.customerId === customer) && (!method || p.method === method) && (!from || p.date >= from) && (!to || p.date <= to))
    .sort((a, b) => b.date.localeCompare(a.date))
  const total = round2(rows.reduce((s, p) => s + p.amount, 0))

  return (
    <>
      <PageHeader title="Payments" subtitle="Every payment and how it was broken down across orders" actions={<Button onClick={() => setModal({})} disabled={!data.customers.length}>Record payment</Button>} />
      <Card bodyClass="">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <Select aria-label="Customer filter" value={customer} onChange={(e) => setCustomer(e.target.value)} className="!w-auto">
            <option value="">All customers</option>
            {[...scopedData.customers].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label="Method filter" value={method} onChange={(e) => setMethod(e.target.value)} className="!w-auto">
            <option value="">All methods</option>
            {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
          </Select>
          <label className="text-xs text-slate-500">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="!w-auto" /></label>
          <label className="text-xs text-slate-500">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="!w-auto" /></label>
          <span className="ml-auto text-sm text-slate-500">{rows.length} payments · <strong className="tabular text-emerald-700">{money(total)}</strong></span>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="No payments found" body={scopedData.payments.length ? 'Try clearing the filters above.' : 'Record the first payment you receive from a customer.'} action={!data.payments.length && data.customers.length > 0 && <Button onClick={() => setModal({})}>Record payment</Button>} />
        ) : (
          <>
          <CardList>
            {rows.map((p) => (
              <li key={p.id} data-testid="payment-card" className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link className="block truncate font-semibold text-slate-900" to={`/customers/${p.customerId}`}>{cname(p.customerId)}</Link>
                    <p className="text-xs text-slate-500">{formatDate(p.date)} · {p.method}{p.reference && ` · ${p.reference}`}</p>
                  </div>
                  <p className="tabular shrink-0 font-semibold text-emerald-700"><Amount compact value={money(p.amount)} /></p>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {p.allocations.map((a) => <span key={a.orderId} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">{ono(a.orderId)}: <span className="tabular font-medium"><Amount compact value={money(a.amount)} /></span></span>)}
                  {unallocated(p) > 0.004 && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Advance: <Amount compact value={money(unallocated(p))} /></span>}
                </div>
                <div className="mt-3 flex gap-2">
                  <Button className="flex-1" variant="secondary" onClick={() => setModal({ payment: p })}>Edit breakdown</Button>
                  <ConfirmButton className="flex-1" variant="dangerGhost" message="Delete this payment?" onConfirm={() => { deletePayment(p.id); toast('Payment deleted') }}>Delete</ConfirmButton>
                </div>
              </li>
            ))}
            <li className="flex justify-between bg-slate-50 px-4 py-3 text-sm font-semibold"><span>Total ({rows.length})</span><span className="tabular text-emerald-700"><Amount compact value={money(total)} /></span></li>
          </CardList>
          <div className="hidden md:block">
          <Table>
            <thead><tr><Th>Date</Th><Th>Customer</Th><Th>Method</Th><Th>Reference</Th><Th right>Amount</Th><Th>Applied to</Th><Th right /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Td>{formatDate(p.date)}</Td>
                  <Td><Link className="text-indigo-700 hover:underline" to={`/customers/${p.customerId}`}>{cname(p.customerId)}</Link></Td>
                  <Td>{p.method}</Td>
                  <Td className="text-slate-500">{p.reference || '—'}</Td>
                  <Td right className="font-semibold text-emerald-700">{money(p.amount)}</Td>
                  <Td className="!whitespace-normal">
                    <div className="flex flex-wrap gap-1">
                      {p.allocations.map((a) => <span key={a.orderId} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">{ono(a.orderId)}: <span className="tabular font-medium">{money(a.amount)}</span></span>)}
                      {unallocated(p) > 0.004 && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Advance: {money(unallocated(p))}</span>}
                    </div>
                  </Td>
                  <Td right>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setModal({ payment: p })}>Edit</Button>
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
      {modal && <PaymentForm open initial={modal.payment} customerId={customer || undefined} onClose={() => setModal(null)} />}
    </>
  )
}
