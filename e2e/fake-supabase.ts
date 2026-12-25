/**
 * Minimal in-memory stand-in for the Supabase Auth + PostgREST APIs, wired up with
 * Playwright request interception. Enough to exercise the app's cloud mode end-to-end
 * without a real Supabase project.
 */
import type { Page, Route } from '@playwright/test'

type Row = Record<string, unknown>
export interface FakeUser {
  email: string
  password: string
}

const PK: Record<string, string> = { customers: 'id', orders: 'id', payments: 'id', settings: 'id', members: 'email' }

export class FakeSupabase {
  tables: Record<string, Row[]> = { customers: [], orders: [], payments: [], settings: [], members: [] }
  users: FakeUser[] = []
  /** requests made by the app, for assertions */
  log: { method: string; table: string }[] = []
  /** make the next N writes to a table fail with HTTP 500 */
  /** Make reads of a table answer late, with the data as it was when they were asked. */
  holdReads: Record<string, Promise<void> | undefined> = {}
  /** How many reads have been held so far. */
  held = 0
  failNext: Record<string, number> = {}
  private tokens = new Map<string, string>() // access token -> email

  constructor(opts: { users: FakeUser[]; members: { email: string; role: 'owner' | 'staff' }[] }) {
    this.users = opts.users
    this.tables.members = opts.members.map((m) => ({ ...m, created_at: new Date().toISOString() }))
  }

  private userJson(email: string) {
    return {
      id: `user-${email}`,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: '2026-01-01T00:00:00Z',
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: '2026-01-01T00:00:00Z',
    }
  }

  private session(email: string) {
    const token = `token-${email}-${Math.random().toString(36).slice(2)}`
    this.tokens.set(token, email)
    return { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `refresh-${token}`, user: this.userJson(email) }
  }

  private emailFor(route: Route): string | null {
    const auth = route.request().headers()['authorization'] ?? ''
    return this.tokens.get(auth.replace(/^Bearer\s+/i, '')) ?? null
  }

  private role(email: string | null) {
    return (this.tables.members.find((m) => String(m.email).toLowerCase() === email?.toLowerCase())?.role as string | undefined) ?? null
  }

  async install(page: Page) {
    // realtime websocket: accept and stay silent
    await page.routeWebSocket(/fake-supabase\.test/, () => {})
    await page.route('http://fake-supabase.test/**', (route) => this.handle(route))
  }

  private json(route: Route, status: number, body: unknown) {
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      body: body === undefined ? '' : JSON.stringify(body),
    })
  }

  private async handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    if (method === 'OPTIONS') return this.json(route, 200, {})
    const path = url.pathname

    /* ------------------------------ auth ------------------------------ */
    if (path === '/auth/v1/token') {
      const body = req.postDataJSON() as { email?: string; password?: string; refresh_token?: string }
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const email = this.tokens.get(String(body.refresh_token).replace(/^refresh-/, ''))
        return email ? this.json(route, 200, this.session(email)) : this.json(route, 400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      }
      const u = this.users.find((x) => x.email === body.email && x.password === body.password)
      if (!u) return this.json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      return this.json(route, 200, this.session(u.email))
    }
    if (path === '/auth/v1/user') {
      const email = this.emailFor(route)
      return email ? this.json(route, 200, this.userJson(email)) : this.json(route, 401, { msg: 'invalid JWT' })
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })

    /* ------------------------------ rest ------------------------------ */
    const email = this.emailFor(route)
    if (path === '/rest/v1/rpc/my_role') return this.json(route, 200, this.role(email))

    const m = path.match(/^\/rest\/v1\/(\w+)$/)
    if (!m) return this.json(route, 404, { message: `fake: no route for ${method} ${path}` })
    const table = m[1]
    this.log.push({ method, table })
    const role = this.role(email)
    // emulate row level security: non-members see nothing and cannot write
    if (!role) return method === 'GET' ? this.json(route, 200, []) : this.json(route, 403, { code: '42501', message: 'new row violates row-level security policy' })
    if (table === 'members' && method !== 'GET' && role !== 'owner') return this.json(route, 403, { code: '42501', message: 'row-level security' })

    const rows = this.tables[table]
    const filters = [...url.searchParams.entries()].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k))
    const matches = (r: Row) =>
      filters.every(([col, expr]) => {
        if (expr === 'not.is.null') return r[col] != null
        const eq = expr.match(/^eq\.(.*)$/)
        if (eq) return String(r[col]) === decodeURIComponent(eq[1])
        return true
      })

    if (method === 'GET') {
      let out = rows.filter(matches)
      const order = url.searchParams.get('order')
      if (order) {
        const col = order.split('.')[0]
        out = [...out].sort((a, b) => String(a[col]).localeCompare(String(b[col])))
      }
      // like the real API: honour offset/limit and never return more than 1,000 rows
      const offset = Number(url.searchParams.get('offset') ?? 0)
      out = out.slice(offset, offset + Math.min(1000, Number(url.searchParams.get('limit') ?? 1000)))
      if (this.holdReads[table]) {
        out = structuredClone(out) // the answer as it was when asked
        this.held++
        await this.holdReads[table]
      }
      return this.json(route, 200, out)
    }

    if (this.failNext[table] > 0) {
      this.failNext[table]--
      return this.json(route, 500, { message: 'simulated server error' })
    }

    if (method === 'POST') {
      const body = req.postDataJSON() as Row | Row[]
      const list = Array.isArray(body) ? body : [body]
      const upsert = /resolution=merge-duplicates/.test(req.headers()['prefer'] ?? '')
      const pk = PK[table]
      // foreign keys (like the real database): orders/payments need their customer first
      if (table === 'orders' || table === 'payments') {
        const missing = list.find((item) => !this.tables.customers.some((c) => c.id === item.customer_id))
        if (missing) return this.json(route, 409, { code: '23503', message: `insert or update on table "${table}" violates foreign key constraint` })
      }
      for (const item of list) {
        const i = rows.findIndex((r) => r[pk] === item[pk])
        if (i >= 0) {
          if (!upsert) return this.json(route, 409, { code: '23505', message: 'duplicate key value violates unique constraint' })
          rows[i] = { ...rows[i], ...item }
        } else rows.push({ ...item })
      }
      return this.json(route, 201, undefined)
    }

    if (method === 'DELETE') {
      const gone = rows.filter(matches)
      this.tables[table] = rows.filter((r) => !matches(r))
      if (table === 'customers') {
        // ON DELETE CASCADE
        const ids = new Set(gone.map((r) => r.id))
        this.tables.orders = this.tables.orders.filter((o) => !ids.has(o.customer_id))
        this.tables.payments = this.tables.payments.filter((p) => !ids.has(p.customer_id))
      }
      return this.json(route, 204, undefined)
    }
    return this.json(route, 405, { message: 'fake: method not allowed' })
  }
}
