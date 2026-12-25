import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_SETTINGS } from './seed'
import type { Allocation, Customer, Data, Order, OrderItem, Payment, Settings } from './types'

/* ------------------------------ row <-> model ------------------------------ */

export interface CustomerRow {
  id: string
  name: string
  contact_person: string
  phone: string
  email: string
  address: string
  credit_limit: number | string
  grace_period_days: number
  notes: string
  created_at: string
  managed_by?: string | null
}
export interface OrderRow {
  id: string
  order_no: string
  customer_id: string
  date: string
  due_date: string
  items: OrderItem[]
  notes: string
}
export interface PaymentRow {
  id: string
  customer_id: string
  date: string
  amount: number | string
  method: string
  reference: string
  notes: string
  allocations: Allocation[]
}

export const toCustomerRow = (c: Customer): CustomerRow => ({
  id: c.id,
  name: c.name,
  contact_person: c.contactPerson,
  phone: c.phone,
  email: c.email,
  address: c.address,
  credit_limit: c.creditLimit,
  grace_period_days: c.gracePeriodDays,
  notes: c.notes,
  created_at: c.createdAt,
  managed_by: c.managedBy ? c.managedBy.toLowerCase() : null,
})
export const fromCustomerRow = (r: CustomerRow): Customer => ({
  id: r.id,
  name: r.name,
  contactPerson: r.contact_person ?? '',
  phone: r.phone ?? '',
  email: r.email ?? '',
  address: r.address ?? '',
  creditLimit: Number(r.credit_limit),
  gracePeriodDays: Number(r.grace_period_days),
  notes: r.notes ?? '',
  createdAt: String(r.created_at).slice(0, 10),
  managedBy: r.managed_by ? String(r.managed_by).toLowerCase() : '',
})
export const toOrderRow = (o: Order): OrderRow => ({
  id: o.id,
  order_no: o.orderNo,
  customer_id: o.customerId,
  date: o.date,
  due_date: o.dueDate,
  items: o.items,
  notes: o.notes,
})
export const fromOrderRow = (r: OrderRow): Order => ({
  id: r.id,
  orderNo: r.order_no,
  customerId: r.customer_id,
  date: String(r.date).slice(0, 10),
  dueDate: String(r.due_date).slice(0, 10),
  items: (r.items ?? []).map((i) => ({ ...i, quantity: Number(i.quantity), rate: Number(i.rate) })),
  notes: r.notes ?? '',
})
export const toPaymentRow = (p: Payment): PaymentRow => ({
  id: p.id,
  customer_id: p.customerId,
  date: p.date,
  amount: p.amount,
  method: p.method,
  reference: p.reference,
  notes: p.notes,
  allocations: p.allocations,
})
export const fromPaymentRow = (r: PaymentRow): Payment => ({
  id: r.id,
  customerId: r.customer_id,
  date: String(r.date).slice(0, 10),
  amount: Number(r.amount),
  method: r.method as Payment['method'],
  reference: r.reference ?? '',
  notes: r.notes ?? '',
  allocations: (r.allocations ?? []).map((a) => ({ orderId: a.orderId, amount: Number(a.amount) })),
})

/* --------------------------------- API ---------------------------------- */

export type Role = 'owner' | 'staff'
export interface Member {
  email: string
  role: Role
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

const CHUNK = 500
async function insertChunks(sb: SupabaseClient, table: string, rows: object[]) {
  for (let i = 0; i < rows.length; i += CHUNK) check(await sb.from(table).insert(rows.slice(i, i + CHUNK)))
}

/**
 * Load every row of a table. Supabase caps each response (1,000 rows by default),
 * so keep asking until a page comes back empty; a short page alone may just mean a lower cap.
 */
async function selectAll(sb: SupabaseClient, table: string): Promise<unknown[]> {
  const out: unknown[] = []
  for (;;) {
    const page = check(await sb.from(table).select('*').order('id').range(out.length, out.length + 999)) as unknown[]
    if (page.length === 0) return out
    out.push(...page)
  }
}

export function createRemote(sb: SupabaseClient) {
  return {
    async myRole(): Promise<Role | null> {
      const role = check(await sb.rpc('my_role'))
      return role === 'owner' || role === 'staff' ? role : null
    },

    async fetchAll(): Promise<Data> {
      const [c, o, p, s] = await Promise.all([
        selectAll(sb, 'customers'),
        selectAll(sb, 'orders'),
        selectAll(sb, 'payments'),
        sb.from('settings').select('data').eq('id', 1).maybeSingle(),
      ])
      const settingsRow = check(s) as { data: Partial<Settings> } | null
      return {
        customers: (c as CustomerRow[]).map(fromCustomerRow),
        orders: (o as OrderRow[]).map(fromOrderRow),
        payments: (p as PaymentRow[]).map(fromPaymentRow),
        settings: { ...DEFAULT_SETTINGS, ...(settingsRow?.data ?? {}) },
      }
    },

    async upsertCustomer(c: Customer) {
      check(await sb.from('customers').upsert({ ...toCustomerRow(c), updated_at: new Date().toISOString() }))
    },
    async deleteCustomer(id: string) {
      // orders & payments are removed by ON DELETE CASCADE
      check(await sb.from('customers').delete().eq('id', id))
    },
    async upsertOrder(o: Order) {
      check(await sb.from('orders').upsert({ ...toOrderRow(o), updated_at: new Date().toISOString() }))
    },
    /** Deletes an order and saves the payments whose breakdown referenced it. */
    async deleteOrder(id: string, changedPayments: Payment[]) {
      if (changedPayments.length) check(await sb.from('payments').upsert(changedPayments.map(toPaymentRow)))
      check(await sb.from('orders').delete().eq('id', id))
    },
    async upsertPayment(p: Payment) {
      check(await sb.from('payments').upsert({ ...toPaymentRow(p), updated_at: new Date().toISOString() }))
    },
    async deletePayment(id: string) {
      check(await sb.from('payments').delete().eq('id', id))
    },
    async saveSettings(s: Settings) {
      check(await sb.from('settings').upsert({ id: 1, data: s, updated_at: new Date().toISOString() }))
    },

    /** Replaces ALL business data (restore backup / upload local data / demo / clear). Owner only by convention. */
    async replaceAll(d: Data) {
      // deleting customers cascades to orders and payments
      check(await sb.from('customers').delete().not('id', 'is', null))
      await insertChunks(sb, 'customers', d.customers.map(toCustomerRow))
      await insertChunks(sb, 'orders', d.orders.map(toOrderRow))
      await insertChunks(sb, 'payments', d.payments.map(toPaymentRow))
      check(await sb.from('settings').upsert({ id: 1, data: d.settings, updated_at: new Date().toISOString() }))
    },

    async listMembers(): Promise<Member[]> {
      return (check(await sb.from('members').select('email, role').order('email')) as Member[]) ?? []
    },
    async addMember(email: string, role: Role) {
      check(await sb.from('members').upsert({ email: email.trim().toLowerCase(), role }))
    },
    async removeMember(email: string) {
      check(await sb.from('members').delete().eq('email', email))
    },

    /** Calls `onChange` (debounced) whenever another device changes data. Returns an unsubscribe fn. */
    subscribe(onChange: () => void) {
      let t: ReturnType<typeof setTimeout> | undefined
      const fire = () => {
        clearTimeout(t)
        t = setTimeout(onChange, 400)
      }
      const ch = sb.channel('ledger-changes')
      for (const table of ['customers', 'orders', 'payments', 'settings']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, fire)
      ch.subscribe()
      return () => {
        clearTimeout(t)
        void sb.removeChannel(ch)
      }
    },
  }
}

export type Remote = ReturnType<typeof createRemote>
