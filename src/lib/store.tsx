import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { summarizeCustomer, type CustomerSummary } from './calc'
import { today } from './dates'
import type { Member, Remote, Role } from './remote'
import { inScope, type Scope } from './scope'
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
      managedBy: str(c.managedBy).toLowerCase(),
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
  const settings = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) }
  if (settings.businessName === 'Textile Ledger') settings.businessName = DEFAULT_SETTINGS.businessName // old default name
  return { customers, orders, payments, settings }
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

export interface CloudSession {
  remote: Remote
  role: Role
  email: string
  signOut: () => void
}

interface Store {
  data: Data
  /** 'cloud' = shared Supabase database with logins, 'local' = this browser only */
  mode: 'local' | 'cloud'
  cloud: Omit<CloudSession, 'remote'> | null
  remote: Remote | null
  loading: boolean
  /** number of cloud saves in flight */
  saving: number
  /** non-empty when something went wrong reading/saving data */
  storageWarning: string
  reload: () => void
  asOf: string
  /** Signed-in email ('' in browser-only mode). */
  me: string
  /** Current customer view: mine / all / a team member / unassigned (always 'all' in browser-only mode). */
  scope: Scope
  setScope: (s: Scope) => void
  /** Team members (cloud mode). */
  members: Member[]
  reloadMembers: () => void
  /** Data limited to the customers in the current scope (and their orders and payments). */
  scopedData: Data
  /** Every customer, regardless of scope (search, lookups). */
  allSummaries: CustomerSummary[]
  /** Customers in the current scope. */
  summaries: CustomerSummary[]
  summaryFor: (customerId: string) => CustomerSummary | undefined
  upsertCustomer: (c: Customer) => void
  /** Create a customer together with their past orders and payments (saved in that order). */
  createCustomerWithHistory: (c: Customer, orders: Order[], payments: Payment[]) => void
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

const SCOPE_KEY = 'vfashion:scope'
function readScope(me: string): Scope {
  try {
    const v = localStorage.getItem(`${SCOPE_KEY}:${me}`)
    if (v === 'mine' || v === 'all' || v === 'unassigned' || v?.startsWith('member:')) return v as Scope
  } catch {
    /* ignore */
  }
  return 'mine'
}

const EMPTY: Data = { customers: [], orders: [], payments: [], settings: { ...DEFAULT_SETTINGS } }

/** Data saved in this browser (used to offer "upload to cloud" after switching to cloud mode). */
export function readLocalData(): Data | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? normalizeData(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function StoreProvider({ children, cloud }: { children: ReactNode; cloud?: CloudSession }) {
  const remote = cloud?.remote ?? null
  const [data, setDataState] = useState<Data>(() => (remote ? EMPTY : load()))
  const dataRef = useRef(data)
  const setData = (d: Data) => {
    dataRef.current = d
    setDataState(d)
  }
  const [loading, setLoading] = useState(!!remote)
  const [saving, setSaving] = useState(0)
  const pendingRef = useRef(0)
  const reloadQueued = useRef(false)
  const savesStarted = useRef(0) // how many saves this device has begun
  const fetchesStarted = useRef(0)
  const newestShown = useRef(0) // number of the newest refresh already on screen
  const [asOf, setAsOf] = useState(today)
  const [storageWarning, setStorageWarning] = useState(
    !remote && recoveredKey ? `Saved data could not be read. A copy was kept in browser storage as "${recoveredKey}". Restore a backup from Settings.` : '',
  )
  const skipWrite = useRef(false)

  /* ----------------------------- cloud mode ----------------------------- */
  const reload = useCallback(() => {
    if (!remote) return
    if (pendingRef.current > 0) {
      reloadQueued.current = true // wait for our own saves to finish first
      return
    }
    const fetchNo = ++fetchesStarted.current
    const savesBefore = savesStarted.current
    remote
      .fetchAll()
      .then((d) => {
        if (fetchNo < newestShown.current) return // a newer refresh is already on screen
        if (pendingRef.current > 0) {
          reloadQueued.current = true
          return
        }
        // something was saved while this was loading, so the answer may not include it: ask again
        if (savesBefore !== savesStarted.current) return reload()
        newestShown.current = fetchNo
        setData(normalizeData(d))
        setLoading(false)
      })
      .catch((e: Error) => {
        setStorageWarning(
          /permission denied for (table|schema|function)/i.test(e.message)
            ? `The database is missing table permissions (${e.message}). The owner should re-run the latest supabase/schema.sql in Supabase → SQL Editor, then reload.`
            : `Could not load data from the cloud: ${e.message}`,
        )
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote])

  useEffect(() => {
    if (!remote) return
    reload()
    const unsub = remote.subscribe(reload)
    const onVisible = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [remote, reload])

  const run = (p: Promise<unknown>) => {
    pendingRef.current++
    savesStarted.current++
    setSaving((n) => n + 1)
    p.then(() => setStorageWarning((w) => (w.startsWith('Could not save') ? '' : w)))
      .catch((e: Error) => {
        setStorageWarning(
          /managed_by/.test(e.message)
            ? 'The database needs a small update for "Managed by". The owner should run supabase/migrations-2026-11-managed-by.sql in Supabase → SQL Editor, then try again.'
            : `Could not save your last change (${e.message}). The latest data from the cloud has been reloaded — please try again.`,
        )
        reloadQueued.current = true
      })
      .finally(() => {
        pendingRef.current--
        setSaving((n) => n - 1)
        if (pendingRef.current === 0 && reloadQueued.current) {
          reloadQueued.current = false
          reload()
        }
      })
  }

  /** Apply a change locally right away, then (in cloud mode) persist it. */
  const commit = (change: (d: Data) => Data, op?: (r: Remote, before: Data, after: Data) => Promise<unknown>) => {
    const before = dataRef.current
    const after = change(before)
    setData(after)
    if (remote && op) run(op(remote, before, after))
  }

  const settingsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /* ----------------------------- local mode ----------------------------- */
  useEffect(() => {
    if (remote) return
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      setStorageWarning('Changes could not be saved in this browser (storage full or blocked). Download a backup from Settings now.')
    }
  }, [data, remote])

  // keep several open tabs in sync instead of overwriting each other
  useEffect(() => {
    if (remote) return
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
  }, [remote])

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

  /* ------------------------------ scope / team ------------------------------ */
  const me = cloud?.email.toLowerCase() ?? ''
  const [scopeState, setScopeState] = useState<Scope>(() => readScope(me))
  const scope: Scope = remote ? scopeState : 'all'
  const setScope = (sc: Scope) => {
    setScopeState(sc)
    try {
      localStorage.setItem(`${SCOPE_KEY}:${me}`, sc)
    } catch {
      /* ignore */
    }
  }
  const [members, setMembers] = useState<Member[]>([])
  const reloadMembers = useCallback(() => {
    remote
      ?.listMembers()
      .then(setMembers)
      .catch(() => {
        /* team list is optional for viewing */
      })
  }, [remote])
  useEffect(() => reloadMembers(), [reloadMembers])

  const allSummaries = useMemo(
    () => data.customers.map((c) => summarizeCustomer(c, data, data.settings, asOf)).sort((a, b) => a.customer.name.localeCompare(b.customer.name)),
    [data, asOf],
  )
  const summaries = useMemo(() => (scope === 'all' ? allSummaries : allSummaries.filter((x) => inScope(x.customer, scope, me))), [allSummaries, scope, me])
  const scopedData = useMemo<Data>(() => {
    if (scope === 'all') return data
    const ids = new Set(summaries.map((x) => x.customer.id))
    return {
      ...data,
      customers: data.customers.filter((c) => ids.has(c.id)),
      orders: data.orders.filter((o) => ids.has(o.customerId)),
      payments: data.payments.filter((p) => ids.has(p.customerId)),
    }
  }, [data, summaries, scope])
  const summaryFor = useCallback((id: string) => allSummaries.find((s) => s.customer.id === id), [allSummaries])

  const replace = (d: Data) => commit(() => d, (r) => r.replaceAll(d))

  const store: Store = {
    data,
    mode: remote ? 'cloud' : 'local',
    cloud: cloud ? { role: cloud.role, email: cloud.email, signOut: cloud.signOut } : null,
    remote,
    loading,
    saving,
    storageWarning,
    reload,
    asOf,
    me,
    scope,
    setScope,
    members,
    reloadMembers,
    scopedData,
    allSummaries,
    summaries,
    summaryFor,
    upsertCustomer: (input) => {
      const isNew = !dataRef.current.customers.some((x) => x.id === input.id)
      const c = remote && isNew && input.managedBy === undefined ? { ...input, managedBy: me } : input
      commit((d) => ({ ...d, customers: upsert(d.customers, c) }), (r) => r.upsertCustomer(c))
    },
    createCustomerWithHistory: (input, orders, payments) => {
      const c = remote && input.managedBy === undefined ? { ...input, managedBy: me } : input
      commit(
        (d) => ({ ...d, customers: upsert(d.customers, c), orders: [...d.orders, ...orders], payments: [...d.payments, ...payments] }),
        async (r) => {
          // the customer must exist before its orders, and orders before payments that reference them
          await r.upsertCustomer(c)
          for (const o of orders) await r.upsertOrder(o)
          for (const p of payments) await r.upsertPayment(p)
        },
      )
    },
    deleteCustomer: (id) =>
      commit(
        (d) => ({
          ...d,
          customers: d.customers.filter((c) => c.id !== id),
          orders: d.orders.filter((o) => o.customerId !== id),
          payments: d.payments.filter((p) => p.customerId !== id),
        }),
        (r) => r.deleteCustomer(id),
      ),
    upsertOrder: (o) => commit((d) => ({ ...d, orders: upsert(d.orders, o) }), (r) => r.upsertOrder(o)),
    deleteOrder: (id) =>
      commit(
        (d) => ({
          ...d,
          orders: d.orders.filter((o) => o.id !== id),
          // free up any payment allocated to this order (becomes customer credit)
          payments: d.payments.map((p) => (p.allocations.some((a) => a.orderId === id) ? { ...p, allocations: p.allocations.filter((a) => a.orderId !== id) } : p)),
        }),
        (r, before, after) => {
          const changed = after.payments.filter((p) => before.payments.find((b) => b.id === p.id) !== p)
          return r.deleteOrder(id, changed)
        },
      ),
    upsertPayment: (p) => commit((d) => ({ ...d, payments: upsert(d.payments, p) }), (r) => r.upsertPayment(p)),
    deletePayment: (id) => commit((d) => ({ ...d, payments: d.payments.filter((p) => p.id !== id) }), (r) => r.deletePayment(id)),
    updateSettings: (s) => {
      commit((d) => ({ ...d, settings: { ...d.settings, ...s } }))
      if (remote) {
        // typing in a settings field shouldn't send a request per keystroke
        clearTimeout(settingsTimer.current)
        settingsTimer.current = setTimeout(() => run(remote.saveSettings(dataRef.current.settings)), 600)
      }
    },
    replaceAll: (d) => replace(normalizeData(d)),
    resetDemo: () => {
      const seed = buildSeed()
      replace(remote ? { ...seed, customers: seed.customers.map((c) => ({ ...c, managedBy: me })) } : seed)
    },
    clearAll: () => replace({ ...EMPTY, settings: dataRef.current.settings }),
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
