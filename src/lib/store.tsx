import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { summarizeCustomer, type CustomerSummary } from './calc'
import { today } from './dates'
import { buildSeed, DEFAULT_SETTINGS } from './seed'
import { PAYMENT_METHODS, type Customer, type Data, type Order, type Payment, type Settings } from './types'

const KEY = 'textile-ledger:v1'

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/**
 * Validates and normalises data from storage or a backup file.
 * Throws if the overall shape is wrong; drops records that cannot be repaired.
 */
export function normalizeData(input: unknown): Data {
  const d = input as Partial<Data> | null
  if (!d || !Array.isArray(d.customers) || !Array.isArray(d.orders) || !Array.isArray(d.payments)) throw new Error('Invalid data')
  const customers: Customer[] = d.customers
    .filter((c) => c && typeof c.id === 'string')
    .map((c) => ({
      id: c.id,
      name: str(c.name, 'Unnamed customer'),
      contactPerson: str(c.contactPerson),
      phone: str(c.phone),
      email: str(c.email),
      address: str(c.address),
      creditLimit: Math.max(0, num(c.creditLimit)),
      gracePeriodDays: Math.max(0, Math.round(num(c.gracePeriodDays, 30))),
      notes: str(c.notes),
      createdAt: isDate(c.createdAt) ? c.createdAt : today(),
    }))
  const custIds = new Set(customers.map((c) => c.id))
  const orders: Order[] = d.orders
    .filter((o) => o && typeof o.id === 'string' && custIds.has(o.customerId) && isDate(o.date))
    .map((o) => ({
      id: o.id,
      orderNo: str(o.orderNo, o.id.slice(0, 8)),
      customerId: o.customerId,
      date: o.date,
      dueDate: isDate(o.dueDate) ? o.dueDate : o.date,
      items: (Array.isArray(o.items) ? o.items : [])
        .filter((i) => i && typeof i === 'object')
        .map((i) => ({ id: str(i.id) || Math.random().toString(36).slice(2), product: str(i.product), quantity: num(i.quantity), unit: str(i.unit, 'm'), rate: num(i.rate) })),
      notes: str(o.notes),
    }))
  const orderIds = new Set(orders.map((o) => o.id))
  const payments: Payment[] = d.payments
    .filter((p) => p && typeof p.id === 'string' && custIds.has(p.customerId) && isDate(p.date))
    .map((p) => ({
      id: p.id,
      customerId: p.customerId,
      date: p.date,
      amount: Math.max(0, num(p.amount)),
      method: PAYMENT_METHODS.includes(p.method) ? p.method : 'Other',
      reference: str(p.reference),
      notes: str(p.notes),
      allocations: (Array.isArray(p.allocations) ? p.allocations : []).filter((a) => a && orderIds.has(a.orderId) && num(a.amount) > 0).map((a) => ({ orderId: a.orderId, amount: num(a.amount) })),
    }))
  return { customers, orders, payments, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } }
}

/** Set when stored data could not be read; the raw copy is preserved under this key. */
let recoveredKey: string | null = null

function load(): Data {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return buildSeed()
  }
  if (!raw) return buildSeed()
  try {
    return normalizeData(JSON.parse(raw))
  } catch {
    // never silently destroy the user's data: keep a copy before falling back
    recoveredKey = `${KEY}:corrupt-${Date.now()}`
    try {
      localStorage.setItem(recoveredKey, raw)
    } catch {
      /* ignore */
    }
    return { customers: [], orders: [], payments: [], settings: { ...DEFAULT_SETTINGS } }
  }
}

interface Store {
  data: Data
  /** non-empty when something went wrong reading/saving data */
  storageWarning: string
  asOf: string
  summaries: CustomerSummary[]
  summaryFor: (customerId: string) => CustomerSummary | undefined
  upsertCustomer: (c: Customer) => void
  deleteCustomer: (id: string) => void
  upsertOrder: (o: Order) => void
  deleteOrder: (id: string) => void
  upsertPayment: (p: Payment) => void
  deletePayment: (id: string) => void
  updateSettings: (s: Partial<Settings>) => void
  replaceAll: (d: Data) => void
  resetDemo: () => void
  clearAll: () => void
}

const Ctx = createContext<Store | null>(null)

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id)
  if (i === -1) return [...list, item]
  const copy = [...list]
  copy[i] = item
  return copy
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(load)
  const [asOf, setAsOf] = useState(today)
  const [storageWarning, setStorageWarning] = useState(
    recoveredKey ? `Saved data could not be read. A copy was kept in browser storage as "${recoveredKey}". Restore a backup from Settings.` : '',
  )
  const skipWrite = useRef(false)

  useEffect(() => {
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      setStorageWarning('Changes could not be saved in this browser (storage full or blocked). Download a backup from Settings now.')
    }
  }, [data])

  // keep several open tabs in sync instead of overwriting each other
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return
      try {
        const next = normalizeData(JSON.parse(e.newValue))
        skipWrite.current = true
        setData(next)
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // roll "today" over at midnight / when the tab becomes visible again
  useEffect(() => {
    const tick = () => setAsOf((prev) => (prev === today() ? prev : today()))
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  const summaries = useMemo(
    () => data.customers.map((c) => summarizeCustomer(c, data, data.settings, asOf)).sort((a, b) => a.customer.name.localeCompare(b.customer.name)),
    [data, asOf],
  )
  const summaryFor = useCallback((id: string) => summaries.find((s) => s.customer.id === id), [summaries])

  const store: Store = {
    data,
    storageWarning,
    asOf,
    summaries,
    summaryFor,
    upsertCustomer: (c) => setData((d) => ({ ...d, customers: upsert(d.customers, c) })),
    deleteCustomer: (id) =>
      setData((d) => ({
        ...d,
        customers: d.customers.filter((c) => c.id !== id),
        orders: d.orders.filter((o) => o.customerId !== id),
        payments: d.payments.filter((p) => p.customerId !== id),
      })),
    upsertOrder: (o) => setData((d) => ({ ...d, orders: upsert(d.orders, o) })),
    deleteOrder: (id) =>
      setData((d) => ({
        ...d,
        orders: d.orders.filter((o) => o.id !== id),
        // free up any payment allocated to this order (becomes customer credit)
        payments: d.payments.map((p) => ({ ...p, allocations: p.allocations.filter((a) => a.orderId !== id) })),
      })),
    upsertPayment: (p) => setData((d) => ({ ...d, payments: upsert(d.payments, p) })),
    deletePayment: (id) => setData((d) => ({ ...d, payments: d.payments.filter((p) => p.id !== id) })),
    updateSettings: (s) => setData((d) => ({ ...d, settings: { ...d.settings, ...s } })),
    replaceAll: (d) => setData(normalizeData(d)),
    resetDemo: () => setData(buildSeed()),
    clearAll: () => setData((d) => ({ customers: [], orders: [], payments: [], settings: d.settings })),
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside StoreProvider')
  return s
}

export function useMoney() {
  const { data } = useStore()
  return useMemo(() => {
    let fmt: Intl.NumberFormat
    try {
      fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: data.settings.currency, maximumFractionDigits: 2 })
    } catch {
      fmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
    return (n: number) => fmt.format(n)
  }, [data.settings.currency])
}
