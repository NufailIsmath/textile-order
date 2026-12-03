import { useMemo, useState } from 'react'
import { OPENING_PREFIX, OPENING_PRODUCT, allocateHistory, autoAllocate, limitStatusFor, lineTotal, orderTotal, projectedUsage, round2 } from '../lib/calc'
import { addDays, formatDate, today } from '../lib/dates'
import { uid } from '../lib/id'
import { memberName } from '../lib/scope'
import { useMoney, useStore } from '../lib/store'
import { PAYMENT_METHODS, type Customer, type Order, type OrderItem, type Payment, type PaymentMethod } from '../lib/types'
import { Amount, Button, Field, Input, LimitBadge, Modal, Select, StatusIcon, Textarea, cx, useToast } from './ui'

/** Customer <option>s; in cloud mode the signed-in member's customers are listed first. */
function CustomerOptions() {
  const { data, mode, me } = useStore()
  const sorted = [...data.customers].sort((a, b) => a.name.localeCompare(b.name))
  if (data.customers.length === 0) return <option value="">No customers yet</option>
  if (mode !== 'cloud') return <>{sorted.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</>
  const mine = sorted.filter((c) => c.managedBy === me)
  const others = sorted.filter((c) => c.managedBy !== me)
  return (
    <>
      {mine.length > 0 && <optgroup label="My customers">{mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
      {others.length > 0 && <optgroup label="Other customers">{others.map((c) => <option key={c.id} value={c.id}>{c.name}{c.managedBy ? ` · ${memberName(c.managedBy)}` : ''}</option>)}</optgroup>}
    </>
  )
}

/* ---------------------------------- Customer --------------------------------- */

type DraftOrder = { id: string; date: string; dueDate: string; dueTouched: boolean; items: OrderItem[] }
type DraftPayment = { id: string; date: string; amount: number; method: PaymentMethod; reference: string }
type Opening = { kind: 'none' | 'owes' | 'credit'; amount: number; asOf: string; dueDate: string; dueTouched: boolean }
const newDraftItem = (): OrderItem => ({ id: uid(), product: '', quantity: NaN, unit: 'm', rate: NaN })

export function CustomerForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: Customer; onSaved?: (c: Customer) => void }) {
  const { upsertCustomer, createCustomerWithHistory, data, mode, me, members } = useStore()
  const money = useMoney()
  const toast = useToast()
  const [c, setC] = useState<Customer>(
    () =>
      initial ?? {
        id: uid(),
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        creditLimit: 100_000,
        gracePeriodDays: 30,
        notes: '',
        createdAt: today(),
        ...(mode === 'cloud' ? { managedBy: me } : {}),
      },
  )
  const [touched, setTouched] = useState(false)
  const [orders, setOrders] = useState<DraftOrder[]>([])
  const [payments, setPayments] = useState<DraftPayment[]>([])
  const isNew = !initial
  const grace = Number.isFinite(c.gracePeriodDays) && c.gracePeriodDays >= 0 ? c.gracePeriodDays : 0
  const [opening, setOpening] = useState<Opening>(() => ({ kind: 'none', amount: NaN, asOf: today(), dueDate: addDays(today(), 30), dueTouched: false }))
  const [showHistory, setShowHistory] = useState(false)
  const patchOpening = (patch: Partial<Opening>) =>
    setOpening((o) => {
      const next = { ...o, ...patch }
      if (patch.asOf && !next.dueTouched) next.dueDate = addDays(patch.asOf, grace)
      return next
    })
  const openingAmount = opening.kind !== 'none' && opening.amount > 0 ? round2(opening.amount) : 0

  const set = <K extends keyof Customer>(k: K, v: Customer[K]) => {
    setC((p) => ({ ...p, [k]: v }))
    // keep auto due dates in step with the grace period
    if (k === 'gracePeriodDays') {
      const g = Number.isFinite(v as number) && (v as number) >= 0 ? (v as number) : 0
      setOrders((os) => os.map((o) => (o.dueTouched ? o : { ...o, dueDate: addDays(o.date, g) })))
      setOpening((o) => (o.dueTouched ? o : { ...o, dueDate: addDays(o.asOf, g) }))
    }
  }

  /* ----------------------------- drafts helpers ----------------------------- */
  const addOrder = () => {
    const date = today()
    setOrders((os) => [...os, { id: uid(), date, dueDate: addDays(date, grace), dueTouched: false, items: [newDraftItem()] }])
  }
  const patchOrder = (id: string, patch: Partial<DraftOrder>) =>
    setOrders((os) =>
      os.map((o) => {
        if (o.id !== id) return o
        const next = { ...o, ...patch }
        if (patch.date && !next.dueTouched) next.dueDate = addDays(patch.date, grace)
        return next
      }),
    )
  const patchItem = (oid: string, iid: string, patch: Partial<OrderItem>) =>
    setOrders((os) => os.map((o) => (o.id === oid ? { ...o, items: o.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)) } : o)))
  const addPayment = () => setPayments((ps) => [...ps, { id: uid(), date: today(), amount: NaN, method: 'Cash', reference: '' }])
  const patchPayment = (id: string, patch: Partial<DraftPayment>) => setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)))

  const orderTotalOf = (o: DraftOrder) => round2(o.items.reduce((sum, i) => sum + lineTotal(i.quantity, i.rate), 0))
  const ordersTotal = round2(orders.reduce((sum, o) => sum + orderTotalOf(o), 0) + (opening.kind === 'owes' ? openingAmount : 0))
  const paidTotal = round2(payments.reduce((sum, p) => sum + (p.amount > 0 ? p.amount : 0), 0) + (opening.kind === 'credit' ? openingAmount : 0))
  const outstanding = round2(ordersTotal - paidTotal)
  const limitValue = data.settings.limitBasis === 'outstanding' ? Math.max(0, outstanding) : ordersTotal
  const startStatus = limitStatusFor(limitValue, c.creditLimit || 0, data.settings.warningThreshold)

  const errors = {
    name: !c.name.trim() ? 'Customer name is required' : data.customers.some((x) => x.id !== c.id && x.name.trim().toLowerCase() === c.name.trim().toLowerCase()) ? 'A customer with this name already exists' : '',
    creditLimit: !(c.creditLimit >= 0) ? 'Enter a valid limit' : '',
    gracePeriodDays: !(c.gracePeriodDays >= 0) || !Number.isInteger(c.gracePeriodDays) ? 'Enter whole days (0 or more)' : '',
    orders: orders.some((o) => o.items.some((i) => !i.product.trim() || !(i.quantity > 0) || !(i.rate >= 0)))
      ? 'Each order line needs a product, a quantity above 0 and a rate'
      : orders.some((o) => o.dueDate < o.date)
        ? 'A due date is before its order date'
        : '',
    payments: payments.some((p) => !(p.amount > 0)) ? 'Each payment needs an amount above 0' : '',
    opening: opening.kind === 'none' ? '' : !(opening.amount > 0) ? 'Enter the old balance amount' : opening.kind === 'owes' && opening.dueDate < opening.asOf ? 'Due date cannot be before the “as of” date' : '',
  }
  const valid = !Object.values(errors).some(Boolean)

  const save = () => {
    setTouched(true)
    if (!valid) return
    const saved = { ...c, name: c.name.trim() }
    if (isNew && (orders.length || payments.length || openingAmount > 0)) {
      let n = data.orders.reduce((m, x) => Math.max(m, Number(x.orderNo.replace(/\D/g, '')) || 0), 1000)
      const openingOrders: Order[] =
        opening.kind === 'owes' && openingAmount > 0
          ? [{
              id: uid(),
              orderNo: `${OPENING_PREFIX}${++n}`,
              customerId: saved.id,
              date: opening.asOf,
              dueDate: opening.dueDate,
              items: [{ id: uid(), product: OPENING_PRODUCT, quantity: 1, unit: 'pcs', rate: openingAmount }],
              notes: 'Old balance entered when the customer was added',
            }]
          : []
      const openingPayments: Payment[] =
        opening.kind === 'credit' && openingAmount > 0
          ? [{ id: uid(), customerId: saved.id, date: opening.asOf, amount: openingAmount, method: 'Other', reference: 'Opening credit', notes: 'Advance / credit the customer already had when added', allocations: [] }]
          : []
      const realOrders: Order[] = [...openingOrders, ...[...orders]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((o) => ({
          id: o.id,
          orderNo: `ORD-${++n}`,
          customerId: saved.id,
          date: o.date,
          dueDate: o.dueDate,
          items: o.items.map((i) => ({ ...i, product: i.product.trim() })),
          notes: '',
        }))]
      const realPayments = allocateHistory(realOrders, [
        ...openingPayments,
        ...payments.map((p) => ({ id: p.id, customerId: saved.id, date: p.date, amount: round2(p.amount), method: p.method, reference: p.reference.trim(), notes: '', allocations: [] })),
      ])
      createCustomerWithHistory(saved, realOrders, realPayments)
      const parts = [
        opening.kind === 'owes' && openingAmount > 0 && `old balance ${money(openingAmount)}`,
        opening.kind === 'credit' && openingAmount > 0 && `credit ${money(openingAmount)}`,
        orders.length > 0 && `${orders.length} order${orders.length === 1 ? '' : 's'}`,
        payments.length > 0 && `${payments.length} payment${payments.length === 1 ? '' : 's'}`,
      ].filter(Boolean)
      toast(`Customer ${saved.name} added with ${parts.join(', ')}`)
    } else {
      upsertCustomer(saved)
      toast(initial ? `Saved changes to ${saved.name}` : `Customer ${saved.name} added`)
    }
    onSaved?.(saved)
    onClose()
  }

  const sectionTitle = (title: string, sub: string, count: number) => (
    <div>
      <p className="text-sm font-semibold text-slate-900">
        {title} {count > 0 && <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{count}</span>}
      </p>
      <p className="text-xs text-slate-500">{sub}</p>
    </div>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide={isNew}
      title={initial ? 'Edit customer' : 'New customer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} variant={isNew && startStatus === 'exceeded' && ordersTotal > 0 ? 'danger' : 'primary'}>
            {initial ? 'Save changes' : 'Create customer'}
          </Button>
        </>
      }
    >
      <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => (e.preventDefault(), save())}>
        <Field label="Customer / business name" className="sm:col-span-2" error={touched ? errors.name : ''}>
          {(id) => <Input id={id} value={c.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Silk Route Garments" />}
        </Field>
        <Field label="Contact person">{(id) => <Input id={id} value={c.contactPerson} onChange={(e) => set('contactPerson', e.target.value)} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} type="tel" inputMode="tel" value={c.phone} placeholder="e.g. 077 123 4567" onChange={(e) => set('phone', e.target.value)} />}</Field>
        <Field label="Email" className="sm:col-span-2">{(id) => <Input id={id} type="email" value={c.email} onChange={(e) => set('email', e.target.value)} />}</Field>
        <Field label="Address" className="sm:col-span-2">{(id) => <Input id={id} value={c.address} onChange={(e) => set('address', e.target.value)} />}</Field>
        <div className="sm:col-span-2 rounded-lg bg-indigo-50/60 p-4 ring-1 ring-indigo-100">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-indigo-700">Credit terms</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={`Maximum purchase limit (${data.settings.currency})`} error={touched ? errors.creditLimit : ''} hint={c.creditLimit > 0 ? `${money(c.creditLimit)} — customer turns red when this is reached` : 'Customer turns red when this is reached'}>
              {(id) => <Input id={id} type="number" inputMode="numeric" min={0} step="1000" value={Number.isNaN(c.creditLimit) ? '' : c.creditLimit} onChange={(e) => set('creditLimit', e.target.valueAsNumber)} />}
            </Field>
            <Field label="Grace period (days)" error={touched ? errors.gracePeriodDays : ''} hint="Days after order date before payment is overdue">
              {(id) => <Input id={id} type="number" inputMode="numeric" min={0} step={1} value={Number.isNaN(c.gracePeriodDays) ? '' : c.gracePeriodDays} onChange={(e) => set('gracePeriodDays', e.target.valueAsNumber)} />}
            </Field>
          </div>
        </div>
        {mode === 'cloud' && (
          <Field label="Managed by" className="sm:col-span-2" hint="Their dashboard and “My customers” view will include this customer">
            {(id) => (
              <Select id={id} value={c.managedBy ?? ''} onChange={(e) => set('managedBy', e.target.value)}>
                <option value="">Unassigned</option>
                {[...new Set([...members.map((m) => m.email.toLowerCase()), ...(me ? [me] : []), ...(c.managedBy ? [c.managedBy] : [])])].map((e) => (
                  <option key={e} value={e}>{e === me ? `Me (${e})` : `${memberName(e)} (${e})`}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={c.notes} onChange={(e) => set('notes', e.target.value)} />}</Field>

        {isNew && (
          <>
            {/* --------------------------- Old balance --------------------------- */}
            <section className="sm:col-span-2 space-y-3 border-t border-slate-100 pt-4" data-testid="opening-balance">
              {sectionTitle('Old balance', 'Starting with an existing customer? Enter what they owe today instead of every past order.', 0)}
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Old balance">
                {([
                  ['none', 'No old balance'],
                  ['owes', 'Customer owes me'],
                  ['credit', 'Customer has credit'],
                ] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={opening.kind === k}
                    onClick={() => patchOpening({ kind: k })}
                    className={cx('rounded-lg px-2 py-2 text-xs font-semibold sm:text-sm cursor-pointer', opening.kind === k ? (k === 'owes' ? 'bg-white text-red-700 shadow-sm' : k === 'credit' ? 'bg-white text-emerald-700 shadow-sm' : 'bg-white text-slate-900 shadow-sm') : 'text-slate-600')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {opening.kind !== 'none' && (
                <div className={cx('grid grid-cols-2 gap-2 rounded-xl p-3 ring-1', opening.kind === 'owes' ? 'bg-red-50/50 ring-red-100' : 'bg-emerald-50/50 ring-emerald-100')}>
                  <Field label={opening.kind === 'owes' ? `Amount they owe (${data.settings.currency})` : `Credit amount (${data.settings.currency})`} className="col-span-2" hint={openingAmount > 0 ? money(openingAmount) : undefined}>
                    {(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="any" value={Number.isNaN(opening.amount) ? '' : opening.amount} onChange={(e) => patchOpening({ amount: e.target.valueAsNumber })} />}
                  </Field>
                  <Field label="Balance as of">{(id) => <Input id={id} type="date" value={opening.asOf} onChange={(e) => e.target.value && patchOpening({ asOf: e.target.value })} />}</Field>
                  {opening.kind === 'owes' ? (
                    <Field label="Old balance due" hint={opening.dueTouched ? undefined : `+${grace} days grace`}>
                      {(id) => <Input id={id} type="date" value={opening.dueDate} onChange={(e) => e.target.value && patchOpening({ dueDate: e.target.value, dueTouched: true })} />}
                    </Field>
                  ) : (
                    <p className="self-end pb-2 text-xs text-emerald-800">Used up automatically by their next orders.</p>
                  )}
                </div>
              )}
              {touched && errors.opening && <p className="text-xs text-red-600">{errors.opening}</p>}
              {!showHistory && (
                <button type="button" onClick={() => setShowHistory(true)} className="text-sm font-medium text-indigo-600 hover:underline cursor-pointer">
                  + Add detailed past orders and payments instead (optional)
                </button>
              )}
            </section>

            {showHistory && (<>
            {/* ------------------------------ Orders ------------------------------ */}
            <section className="sm:col-span-2 space-y-3 border-t border-slate-100 pt-4" data-testid="opening-orders">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {sectionTitle('Orders', 'Optional — add orders this customer already has, with their dates', orders.length)}
                <Button size="sm" variant="secondary" onClick={addOrder}>+ Add order</Button>
              </div>
              {orders.map((o, oi) => (
                <div key={o.id} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="draft-order">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Order {oi + 1}</p>
                    <button type="button" className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer" onClick={() => setOrders((os) => os.filter((x) => x.id !== o.id))}>Remove</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Order date">{(id) => <Input id={id} type="date" value={o.date} onChange={(e) => e.target.value && patchOrder(o.id, { date: e.target.value })} />}</Field>
                    <Field label="Payment due" hint={o.dueTouched ? undefined : `+${grace} days grace`}>
                      {(id) => <Input id={id} type="date" value={o.dueDate} onChange={(e) => e.target.value && patchOrder(o.id, { dueDate: e.target.value, dueTouched: true })} />}
                    </Field>
                  </div>
                  <div className="mt-2 space-y-2">
                    {o.items.map((i, ii) => (
                      <div key={i.id} className="grid grid-cols-12 gap-2">
                        <Input aria-label={`Order ${oi + 1} product ${ii + 1}`} className="col-span-12 sm:col-span-5" placeholder="Product / fabric" value={i.product} onChange={(e) => patchItem(o.id, i.id, { product: e.target.value })} />
                        <Input aria-label={`Order ${oi + 1} quantity ${ii + 1}`} className="col-span-4 sm:col-span-2" type="number" inputMode="decimal" min={0} step="any" placeholder="Qty" value={Number.isNaN(i.quantity) ? '' : i.quantity} onChange={(e) => patchItem(o.id, i.id, { quantity: e.target.valueAsNumber })} />
                        <Select aria-label={`Order ${oi + 1} unit ${ii + 1}`} className="col-span-3 sm:col-span-2" value={i.unit} onChange={(e) => patchItem(o.id, i.id, { unit: e.target.value })}>
                          {['m', 'yd', 'kg', 'pcs', 'roll'].map((u) => <option key={u}>{u}</option>)}
                        </Select>
                        <Input aria-label={`Order ${oi + 1} rate ${ii + 1}`} className="col-span-5 sm:col-span-3" type="number" inputMode="decimal" min={0} step="any" placeholder="Rate" value={Number.isNaN(i.rate) ? '' : i.rate} onChange={(e) => patchItem(o.id, i.id, { rate: e.target.valueAsNumber })} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <button type="button" className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer" onClick={() => setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, items: [...x.items, newDraftItem()] } : x)))}>+ Add line</button>
                    <span className="text-sm">Total <strong className="tabular">{money(orderTotalOf(o))}</strong></span>
                  </div>
                </div>
              ))}
              {touched && errors.orders && <p className="text-xs text-red-600">{errors.orders}</p>}
            </section>

            {/* ----------------------------- Payments ----------------------------- */}
            <section className="sm:col-span-2 space-y-3 border-t border-slate-100 pt-4" data-testid="opening-payments">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {sectionTitle('Payments received', 'Optional — each payment is applied to the oldest open orders on its date', payments.length)}
                <Button size="sm" variant="secondary" onClick={addPayment}>+ Add payment</Button>
              </div>
              {payments.map((p, pi) => (
                <div key={p.id} className="rounded-xl bg-emerald-50/50 p-3 ring-1 ring-emerald-100" data-testid="draft-payment">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Payment {pi + 1}</p>
                    <button type="button" className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer" onClick={() => setPayments((ps) => ps.filter((x) => x.id !== p.id))}>Remove</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Payment date">{(id) => <Input id={id} type="date" value={p.date} onChange={(e) => e.target.value && patchPayment(p.id, { date: e.target.value })} />}</Field>
                    <Field label={`Amount (${data.settings.currency})`}>
                      {(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="any" value={Number.isNaN(p.amount) ? '' : p.amount} onChange={(e) => patchPayment(p.id, { amount: e.target.valueAsNumber })} />}
                    </Field>
                    <Field label="Method">
                      {(id) => (
                        <Select id={id} value={p.method} onChange={(e) => patchPayment(p.id, { method: e.target.value as PaymentMethod })}>
                          {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                        </Select>
                      )}
                    </Field>
                    <Field label="Reference">{(id) => <Input id={id} value={p.reference} placeholder="Cheque / txn no." onChange={(e) => patchPayment(p.id, { reference: e.target.value })} />}</Field>
                  </div>
                </div>
              ))}
              {touched && errors.payments && <p className="text-xs text-red-600">{errors.payments}</p>}
            </section>
            </>)}

            {(orders.length > 0 || payments.length > 0 || openingAmount > 0) && (
              <div
                data-testid="opening-summary"
                data-limit-status={startStatus}
                className={cx('sm:col-span-2 rounded-xl p-4 text-sm ring-1', startStatus === 'exceeded' ? 'bg-red-50 text-red-900 ring-red-200' : startStatus === 'warning' ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-slate-50 text-slate-800 ring-slate-200')}
              >
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="min-w-0"><p className="text-xs opacity-70">Ordered</p><p className="tabular text-sm font-semibold sm:text-base"><Amount compact value={money(ordersTotal)} className="justify-center" /></p></div>
                  <div className="min-w-0"><p className="text-xs opacity-70">Paid</p><p className="tabular text-sm font-semibold text-emerald-700 sm:text-base"><Amount compact value={money(paidTotal)} className="justify-center" /></p></div>
                  <div className="min-w-0"><p className="text-xs opacity-70">{outstanding < 0 ? 'Advance' : 'Outstanding'}</p><p className="tabular text-sm font-semibold sm:text-base"><Amount compact value={money(Math.abs(outstanding))} className="justify-center" /></p></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-3">
                  <span>
                    {startStatus === 'exceeded'
                      ? `This customer will start over their limit by ${money(round2(limitValue - (c.creditLimit || 0)))}.`
                      : `Starts at ${c.creditLimit > 0 ? Math.round((limitValue / c.creditLimit) * 100) : 0}% of their limit.`}
                  </span>
                  <LimitBadge status={startStatus} />
                </div>
              </div>
            )}
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/* ----------------------------------- Order ----------------------------------- */

const emptyItem = (): OrderItem => ({ id: uid(), product: '', quantity: 1, unit: 'm', rate: 0 })

export function OrderForm({ open, onClose, initial, customerId }: { open: boolean; onClose: () => void; initial?: Order; customerId?: string }) {
  const { data, upsertOrder, summaryFor, me } = useStore()
  const money = useMoney()
  const toast = useToast()
  const firstCustomer = customerId ?? (data.customers.find((c) => c.managedBy === me) ?? [...data.customers].sort((a, b) => a.name.localeCompare(b.name))[0])?.id ?? ''
  const [o, setO] = useState<Order>(() => {
    if (initial) return structuredClone(initial)
    const cust = data.customers.find((c) => c.id === firstCustomer)
    const date = today()
    const n = data.orders.reduce((m, x) => Math.max(m, Number(x.orderNo.replace(/\D/g, '')) || 0), 1000) + 1
    return { id: uid(), orderNo: `ORD-${n}`, customerId: firstCustomer, date, dueDate: addDays(date, cust?.gracePeriodDays ?? 30), items: [emptyItem()], notes: '' }
  })
  const [dueTouched, setDueTouched] = useState(!!initial)
  const [touched, setTouched] = useState(false)
  const customer = data.customers.find((c) => c.id === o.customerId)

  const set = <K extends keyof Order>(k: K, v: Order[K]) =>
    setO((p) => {
      const next = { ...p, [k]: v }
      if (!dueTouched && (k === 'date' || k === 'customerId')) {
        const cust = data.customers.find((c) => c.id === next.customerId)
        next.dueDate = addDays(next.date, cust?.gracePeriodDays ?? 30)
      }
      return next
    })
  const setItem = (id: string, patch: Partial<OrderItem>) => setO((p) => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))

  const total = orderTotal({ ...o, items: o.items.map((i) => ({ ...i, quantity: i.quantity || 0, rate: i.rate || 0 })) })
  const summary = summaryFor(o.customerId)
  const paidOnOrder = round2(data.payments.reduce((sum, p) => sum + p.allocations.filter((a) => a.orderId === o.id).reduce((x, a) => x + a.amount, 0), 0))
  const projection = useMemo(() => {
    if (!summary) return null
    const previous = initial ? orderTotal(initial) : 0
    return projectedUsage(summary, total - previous, data.settings)
  }, [summary, total, initial, data.settings])

  const errors = {
    customer: !customer ? 'Choose a customer' : '',
    orderNo: !o.orderNo.trim() ? 'Required' : data.orders.some((x) => x.id !== o.id && x.orderNo === o.orderNo.trim()) ? 'Order number already used' : '',
    items: o.items.some((i) => !i.product.trim() || !(i.quantity > 0) || !(i.rate >= 0)) ? 'Each line needs a product, quantity > 0 and a rate' : '',
    dueDate: o.dueDate < o.date ? 'Due date cannot be before order date' : '',
    paid: paidOnOrder > total + 0.004 ? `Total cannot be less than the ${money(paidOnOrder)} already paid on this order. Edit the payment breakdown first.` : '',
  }
  const valid = !Object.values(errors).some(Boolean)

  const save = () => {
    setTouched(true)
    if (!valid) return
    upsertOrder({ ...o, orderNo: o.orderNo.trim(), items: o.items.map((i) => ({ ...i, product: i.product.trim() })) })
    toast(
      projection?.status === 'exceeded' ? `Order ${o.orderNo.trim()} saved — ${customer?.name} is over their limit` : `Order ${o.orderNo.trim()} saved (${money(total)})`,
      projection?.status === 'exceeded' ? 'warning' : 'success',
    )
    onClose()
  }

  return (
    <Modal
      wide
      open={open}
      onClose={onClose}
      title={initial ? `Edit order ${initial.orderNo}` : 'New order'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} variant={projection?.status === 'exceeded' ? 'danger' : 'primary'}>
            {projection?.status === 'exceeded' ? 'Save anyway (over limit)' : initial ? 'Save changes' : 'Create order'}
          </Button>
        </>
      }
    >
      <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save())}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Field label="Customer" className="sm:col-span-2" error={touched ? errors.customer : ''}>
            {(id) => (
              <Select id={id} value={o.customerId} onChange={(e) => set('customerId', e.target.value)} disabled={!!initial}>
                <CustomerOptions />
              </Select>
            )}
          </Field>
          <Field label="Order no." className="sm:col-span-2" error={touched ? errors.orderNo : ''}>
            {(id) => <Input id={id} value={o.orderNo} onChange={(e) => set('orderNo', e.target.value)} />}
          </Field>
          <Field label="Order date" className="sm:col-span-2">{(id) => <Input id={id} type="date" value={o.date} onChange={(e) => e.target.value && set('date', e.target.value)} />}</Field>
          <Field label="Payment due" className="sm:col-span-2" error={touched ? errors.dueDate : ''} hint={customer ? `Grace period: ${customer.gracePeriodDays} days` : undefined}>
            {(id) => <Input id={id} type="date" value={o.dueDate} onChange={(e) => { setDueTouched(true); if (e.target.value) set('dueDate', e.target.value) }} />}
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-slate-700">Items</p>
            <Button size="sm" variant="secondary" onClick={() => setO((p) => ({ ...p, items: [...p.items, emptyItem()] }))}>+ Add line</Button>
          </div>
          <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">
            <div className="hidden grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
              <span className="col-span-4">Product / fabric</span><span className="col-span-2">Qty</span><span className="col-span-1">Unit</span><span className="col-span-2">Rate</span><span className="col-span-3 text-right">Amount</span>
            </div>
            {o.items.map((i, idx) => (
              <div key={i.id} className="grid grid-cols-12 items-center gap-2 border-t border-slate-100 px-3 py-2 first:border-t-0 sm:first:border-t">
                <Input aria-label={`Product ${idx + 1}`} className="col-span-12 sm:col-span-4" placeholder="e.g. Cotton poplin" value={i.product} onChange={(e) => setItem(i.id, { product: e.target.value })} />
                <Input aria-label={`Quantity ${idx + 1}`} className="col-span-4 sm:col-span-2" type="number" inputMode="decimal" placeholder="Qty" min={0} step="any" value={Number.isNaN(i.quantity) ? '' : i.quantity} onChange={(e) => setItem(i.id, { quantity: e.target.valueAsNumber })} />
                <Select aria-label={`Unit ${idx + 1}`} className="col-span-3 sm:col-span-1 !px-2" value={i.unit} onChange={(e) => setItem(i.id, { unit: e.target.value })}>
                  {['m', 'yd', 'kg', 'pcs', 'roll'].map((u) => <option key={u}>{u}</option>)}
                </Select>
                <Input aria-label={`Rate ${idx + 1}`} className="col-span-5 sm:col-span-2" type="number" inputMode="decimal" placeholder="Rate" min={0} step="any" value={Number.isNaN(i.rate) ? '' : i.rate} onChange={(e) => setItem(i.id, { rate: e.target.valueAsNumber })} />
                <div className="col-span-12 flex items-center justify-end gap-2 sm:col-span-3">
                  <span className="text-xs text-slate-400 sm:hidden">Amount</span>
                  <span className="tabular text-sm font-medium whitespace-nowrap">{money(lineTotal(i.quantity, i.rate))}</span>
                  <button type="button" aria-label={`Remove line ${idx + 1}`} disabled={o.items.length === 1} onClick={() => setO((p) => ({ ...p, items: p.items.filter((x) => x.id !== i.id) }))} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-red-600 disabled:invisible cursor-pointer">✕</button>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2.5">
              <span className="text-sm font-medium text-slate-600">Order total</span>
              <span className="tabular text-base font-semibold text-slate-900" data-testid="order-total">{money(total)}</span>
            </div>
          </div>
          {touched && errors.items && <p className="mt-1 text-xs text-red-600">{errors.items}</p>}
          {errors.paid && <p className="mt-1 text-xs font-medium text-red-600" role="alert">{errors.paid}</p>}
        </div>

        {customer && projection && (
          <div
            data-testid="limit-projection"
            role={projection.status === 'exceeded' ? 'alert' : undefined}
            className={cx(
              'flex gap-3 rounded-lg p-3 text-sm ring-1',
              projection.status === 'exceeded' ? 'border-l-4 border-l-red-600 bg-red-50 text-red-900 ring-red-200' : projection.status === 'warning' ? 'border-l-4 border-l-amber-400 bg-amber-50 text-amber-900 ring-amber-200' : 'bg-emerald-50 text-emerald-900 ring-emerald-200',
            )}
          >
            <StatusIcon status={projection.status} className={cx('mt-0.5 h-5 w-5', projection.status === 'exceeded' ? 'text-red-600' : projection.status === 'warning' ? 'text-amber-500' : 'text-emerald-600')} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {projection.status === 'exceeded'
                    ? projection.value > customer.creditLimit
                      ? `This order puts ${customer.name} over their limit by ${money(round2(projection.value - customer.creditLimit))}`
                      : `This order brings ${customer.name} to their maximum limit`
                    : projection.status === 'warning'
                      ? `${customer.name} will be close to their limit`
                      : `${customer.name} stays within their limit`}
                </p>
                <LimitBadge status={projection.status} />
              </div>
              <p className="mt-1">
                After this order, {customer.name}'s {data.settings.limitBasis === 'outstanding' ? 'outstanding balance' : 'total purchases'} will be{' '}
                <strong className="tabular">{money(projection.value)}</strong> of {money(customer.creditLimit)} limit ({Number.isFinite(projection.pct) ? Math.round(projection.pct) : '∞'}%).
              </p>
              {projection.status === 'exceeded' && <p className="mt-1 text-xs">You can still save it, but consider collecting payment first.</p>}
            </div>
          </div>
        )}

        <Field label="Notes">{(id) => <Textarea id={id} value={o.notes} onChange={(e) => set('notes', e.target.value)} />}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/* ---------------------------------- Payment ---------------------------------- */

export function PaymentForm({ open, onClose, initial, customerId, orderId }: { open: boolean; onClose: () => void; initial?: Payment; customerId?: string; orderId?: string }) {
  const { data, upsertPayment, summaryFor, asOf, me } = useStore()
  const money = useMoney()
  const toast = useToast()
  const [p, setP] = useState<Payment>(() =>
    initial
      ? structuredClone(initial)
      : { id: uid(), customerId: customerId ?? (data.customers.find((c) => c.managedBy === me) ?? [...data.customers].sort((a, b) => a.name.localeCompare(b.name))[0])?.id ?? '', date: today(), amount: NaN, method: 'Cash', reference: '', notes: '', allocations: [] },
  )
  const [touched, setTouched] = useState(false)
  const summary = summaryFor(p.customerId)

  // Balances per order excluding the payment being edited, so editing is consistent.
  const openOrders = useMemo(() => {
    if (!summary) return []
    return summary.orders
      .map((ov) => {
        const prevThis = initial?.allocations.find((a) => a.orderId === ov.order.id)?.amount ?? 0
        return { ...ov, paid: round2(ov.paid - prevThis), balance: round2(ov.total - (ov.paid - prevThis)) }
      })
      .filter((ov) => ov.balance > 0.004 || p.allocations.some((a) => a.orderId === ov.order.id))
      .sort((a, b) => a.order.dueDate.localeCompare(b.order.dueDate))
  }, [summary, initial, p.allocations])

  const [allocTouched, setAllocTouched] = useState(!!initial)
  const setAmount = (amount: number) => {
    // keep a breakdown the user edited by hand; only auto-suggest while it is untouched
    setP((prev) => ({ ...prev, amount, allocations: allocTouched ? prev.allocations : Number.isFinite(amount) && amount > 0 ? suggest(amount) : [] }))
  }
  const suggest = (amount: number) => {
    if (orderId) {
      const target = openOrders.find((o) => o.order.id === orderId)
      if (target) {
        const first = round2(Math.min(amount, target.balance))
        const rest = autoAllocate(amount - first, openOrders.filter((o) => o.order.id !== orderId))
        return [{ orderId, amount: first }, ...rest].filter((a) => a.amount > 0)
      }
    }
    return autoAllocate(amount, openOrders)
  }
  const setAlloc = (oid: string, amount: number) => {
    setAllocTouched(true)
    applyAlloc(oid, amount)
  }
  const applyAlloc = (oid: string, amount: number) =>
    setP((prev) => {
      const rest = prev.allocations.filter((a) => a.orderId !== oid)
      return { ...prev, allocations: Number.isFinite(amount) && amount > 0 ? [...rest, { orderId: oid, amount: round2(amount) }] : rest }
    })

  const allocated = round2(p.allocations.reduce((s, a) => s + a.amount, 0))
  const remainder = round2((p.amount || 0) - allocated)
  const overAlloc = p.allocations.find((a) => {
    const o = openOrders.find((x) => x.order.id === a.orderId)
    return o && a.amount > o.balance + 0.004
  })
  const errors = {
    customer: !summary ? 'Choose a customer' : '',
    amount: !(p.amount > 0) ? 'Enter an amount greater than 0' : '',
    alloc: remainder < -0.004 ? `Breakdown exceeds payment by ${money(-remainder)}` : overAlloc ? 'An allocation is larger than the order balance' : '',
  }
  const valid = !Object.values(errors).some(Boolean)
  const save = () => {
    setTouched(true)
    if (!valid) return
    upsertPayment({ ...p, amount: round2(p.amount) })
    toast(initial ? 'Payment updated' : `Payment of ${money(round2(p.amount))} recorded for ${data.customers.find((c) => c.id === p.customerId)?.name ?? 'customer'}`)
    onClose()
  }

  return (
    <Modal
      wide
      open={open}
      onClose={onClose}
      title={initial ? 'Edit payment' : 'Record payment'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>{initial ? 'Save changes' : 'Record payment'}</Button>
        </>
      }
    >
      <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save())}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Customer" error={touched ? errors.customer : ''}>
            {(id) => (
              <Select id={id} value={p.customerId} disabled={!!initial} onChange={(e) => setP((prev) => ({ ...prev, customerId: e.target.value, allocations: [] }))}>
                <CustomerOptions />
              </Select>
            )}
          </Field>
          <Field label="Payment date">{(id) => <Input id={id} type="date" value={p.date} onChange={(e) => e.target.value && setP((x) => ({ ...x, date: e.target.value }))} />}</Field>
          <Field label={`Amount received (${data.settings.currency})`} error={touched ? errors.amount : ''} hint={summary ? (p.amount > 0 ? `${money(p.amount)} · currently owes ${money(summary.outstanding)}` : `Currently owes: ${money(summary.outstanding)}`) : undefined}>
            {(id) => <Input id={id} type="number" inputMode="decimal" placeholder="0" min={0} step="any" value={Number.isNaN(p.amount) ? '' : p.amount} onChange={(e) => setAmount(e.target.valueAsNumber)} />}
          </Field>
          <Field label="Method">
            {(id) => (
              <Select id={id} value={p.method} onChange={(e) => setP((x) => ({ ...x, method: e.target.value as PaymentMethod }))}>
                {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Reference (cheque / transaction no.)" className="sm:col-span-2">{(id) => <Input id={id} value={p.reference} onChange={(e) => setP((x) => ({ ...x, reference: e.target.value }))} />}</Field>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-slate-700">Payment breakdown</p>
              <p className="text-xs text-slate-500">How this payment is applied to the customer's open orders. Oldest due first by default — edit any line.</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={!(p.amount > 0)} onClick={() => { setAllocTouched(false); setP((x) => ({ ...x, allocations: suggest(x.amount) })) }}>Auto-allocate</Button>
              <Button size="sm" variant="ghost" onClick={() => { setAllocTouched(true); setP((x) => ({ ...x, allocations: [] })) }}>Clear</Button>
            </div>
          </div>
          {openOrders.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 ring-1 ring-slate-200">No unpaid orders — the full amount will be kept as an advance / credit.</p>
          ) : (
            <div className="overflow-hidden rounded-lg ring-1 ring-slate-200" data-testid="allocation-table">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Order</th>
                    <th className="hidden px-3 py-2 text-left font-semibold sm:table-cell">Due</th>
                    <th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Balance</th>
                    <th className="px-3 py-2 text-right font-semibold">Apply</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openOrders.map((ov) => {
                    const a = p.allocations.find((x) => x.orderId === ov.order.id)
                    const late = ov.order.dueDate < asOf
                    return (
                      <tr key={ov.order.id}>
                        <td className="px-3 py-2">
                          <span className="block font-medium whitespace-nowrap">{ov.order.orderNo}</span>
                          <span className={cx('block text-xs sm:hidden', late ? 'font-medium text-red-600' : 'text-slate-500')}>{late ? 'Overdue · ' : 'Due '}{formatDate(ov.order.dueDate)}</span>
                          <span className="tabular block text-xs text-slate-600 sm:hidden">Balance {money(ov.balance)}</span>
                        </td>
                        <td className={cx('hidden px-3 py-2 sm:table-cell', late && 'font-medium text-red-600')}>{formatDate(ov.order.dueDate)}{late && ' (overdue)'}</td>
                        <td className="tabular hidden px-3 py-2 text-right whitespace-nowrap sm:table-cell">{money(ov.balance)}</td>
                        <td className="py-1.5 pr-2 pl-1 text-right sm:px-3">
                          <div className="flex items-center justify-end gap-0.5 sm:gap-1">
                            <Input aria-label={`Apply to ${ov.order.orderNo}`} type="number" inputMode="decimal" min={0} step="any" className="!w-24 text-right sm:!w-32" value={a?.amount ?? ''} placeholder="0" onChange={(e) => setAlloc(ov.order.id, e.target.valueAsNumber)} />
                            <Button size="sm" variant="ghost" title="Pay full balance" onClick={() => setAlloc(ov.order.id, ov.balance)}>Full</Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-2 flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm">
            <span className="text-slate-500">Allocated: <strong className="tabular text-slate-900">{money(allocated)}</strong></span>
            <span className={cx(remainder < -0.004 ? 'text-red-600' : 'text-slate-500')}>
              {remainder < -0.004 ? 'Over by' : 'Advance / unallocated'}: <strong className="tabular" data-testid="unallocated">{money(Math.abs(remainder))}</strong>
            </span>
            {p.amount > 0 && Math.abs(remainder) <= 0.004 && (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><StatusIcon status="ok" className="h-4 w-4" />Fully applied</span>
            )}
          </div>
          {touched && errors.alloc && <p className="mt-1 text-right text-xs text-red-600">{errors.alloc}</p>}
        </div>

        <Field label="Notes">{(id) => <Textarea id={id} value={p.notes} onChange={(e) => setP((x) => ({ ...x, notes: e.target.value }))} />}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
