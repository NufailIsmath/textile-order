import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { summarizeCustomer, type CustomerSummary } from './calc'
import { today } from './dates'
import { buildSeed, DEFAULT_SETTINGS } from './seed'
import type { Customer, Data, Order, Payment, Settings } from './types'

const KEY = 'textile-ledger:v1'

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as Data
      return { ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return buildSeed()
}

interface Store {
  data: Data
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
  const asOf = today()

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      /* storage may be unavailable */
    }
  }, [data])

  const summaries = useMemo(
    () => data.customers.map((c) => summarizeCustomer(c, data, data.settings, asOf)).sort((a, b) => a.customer.name.localeCompare(b.customer.name)),
    [data, asOf],
  )
  const summaryFor = useCallback((id: string) => summaries.find((s) => s.customer.id === id), [summaries])

  const store: Store = {
    data,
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
    replaceAll: (d) => setData({ ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } }),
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
