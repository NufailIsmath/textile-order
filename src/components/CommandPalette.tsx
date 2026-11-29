import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMoney, useStore } from '../lib/store'
import { Icons } from './icons'
import { STATUS_LABEL, cx } from './ui'

export interface PaletteAction {
  id: string
  label: string
  hint?: string
  icon: ReactNode
  run: () => void
}

interface Item {
  id: string
  group: string
  label: string
  sub?: string
  icon: ReactNode
  tone?: 'red' | 'amber'
  keywords: string
  run: () => void
}

/** Ctrl/⌘+K search: jump to any page, customer or order, or start a common action. */
export default function CommandPalette({ open, onClose, actions }: { open: boolean; onClose: () => void; actions: PaletteAction[] }) {
  const { allSummaries: summaries } = useStore()
  const money = useMoney()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setActive(0)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  const all = useMemo<Item[]>(() => {
    const go = (to: string) => () => nav(to)
    const pages: Item[] = [
      { id: 'p-dash', group: 'Pages', label: 'Dashboard', icon: Icons.dashboard('h-4 w-4'), keywords: 'home overview', run: go('/') },
      { id: 'p-cust', group: 'Pages', label: 'Customers', icon: Icons.customers('h-4 w-4'), keywords: 'clients buyers', run: go('/customers') },
      { id: 'p-ord', group: 'Pages', label: 'Orders', icon: Icons.orders('h-4 w-4'), keywords: 'sales invoices', run: go('/orders') },
      { id: 'p-over', group: 'Pages', label: 'Orders — grace period exceeded', icon: Icons.orders('h-4 w-4'), tone: 'red', keywords: 'overdue late', run: go('/orders?status=Overdue') },
      { id: 'p-pay', group: 'Pages', label: 'Payments', icon: Icons.payments('h-4 w-4'), keywords: 'receipts collections', run: go('/payments') },
      { id: 'p-rep', group: 'Pages', label: 'Reports', icon: Icons.reports('h-4 w-4'), keywords: 'aging csv export print', run: go('/reports') },
      { id: 'p-set', group: 'Pages', label: 'Settings', icon: Icons.settings('h-4 w-4'), keywords: 'team backup currency limit', run: go('/settings') },
    ]
    const acts: Item[] = actions.map((a) => ({ id: a.id, group: 'Actions', label: a.label, sub: a.hint, icon: a.icon, keywords: 'new add create', run: a.run }))
    const customers: Item[] = summaries.map((s) => ({
      id: `c-${s.customer.id}`,
      group: 'Customers',
      label: s.customer.name,
      sub: `${money(s.outstanding)} outstanding${s.overdueOrders ? ' · grace period exceeded' : ''}${s.limitStatus === 'exceeded' ? ' · limit exceeded' : ''}`,
      icon: Icons.customers('h-4 w-4'),
      tone: s.limitStatus === 'exceeded' || s.overdueOrders ? 'red' : s.limitStatus === 'warning' ? 'amber' : undefined,
      keywords: `${s.customer.contactPerson} ${s.customer.phone} ${s.customer.email}`,
      run: go(`/customers/${s.customer.id}`),
    }))
    const orders: Item[] = summaries.flatMap((s) =>
      s.orders.map((o) => ({
        id: `o-${o.order.id}`,
        group: 'Orders',
        label: `${o.order.orderNo} · ${s.customer.name}`,
        sub: `${money(o.total)} · ${STATUS_LABEL[o.status]}`,
        icon: Icons.orders('h-4 w-4'),
        tone: o.status === 'Overdue' ? ('red' as const) : undefined,
        keywords: o.order.items.map((i) => i.product).join(' '),
        run: go(`/customers/${s.customer.id}`),
      })),
    )
    return [...acts, ...pages, ...customers, ...orders]
  }, [summaries, actions, money, nav])

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return all.filter((i) => i.group === 'Actions' || i.group === 'Pages')
    const terms = t.split(/\s+/)
    const hits = all.filter((i) => terms.every((w) => `${i.label} ${i.sub ?? ''} ${i.keywords}`.toLowerCase().includes(w)))
    // cap each group so one group can't flood the list
    const per: Record<string, number> = {}
    return hits.filter((i) => (per[i.group] = (per[i.group] ?? 0) + 1) <= 6)
  }, [q, all])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null
  const choose = (i: Item | undefined) => {
    if (!i) return
    onClose()
    i.run()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(results.length - 1, a + 1)))
    else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)))
    else if (e.key === 'Enter') (e.preventDefault(), choose(results[active]))
    else if (e.key === 'Escape') (e.preventDefault(), onClose())
  }

  let lastGroup = ''
  return (
    <div className="no-print fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/50 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <span className="text-slate-400">{Icons.search('h-5 w-5')}</span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search customers, orders, pages…"
            className="h-14 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[active] ? `pal-${results[active].id}` : undefined}
            aria-label="Search"
          />
          <kbd className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 sm:block">Esc</kbd>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" className="max-h-[60vh] overflow-y-auto p-2">
          {results.length === 0 && <p className="px-3 py-10 text-center text-sm text-slate-500">No matches for “{q}”</p>}
          {results.map((i, idx) => {
            const header = i.group !== lastGroup ? (lastGroup = i.group) : null
            return (
              <div key={i.id}>
                {header && <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{header}</p>}
                <button
                  id={`pal-${i.id}`}
                  data-idx={idx}
                  role="option"
                  aria-selected={idx === active}
                  onMouseMove={() => setActive(idx)}
                  onClick={() => choose(i)}
                  className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left cursor-pointer', idx === active ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700')}
                >
                  <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg', i.tone === 'red' ? 'bg-red-50 text-red-600' : i.tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500')}>{i.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate text-sm font-medium', i.tone === 'red' && 'text-red-700')}>{i.label}</span>
                    {i.sub && <span className="block truncate text-xs text-slate-500">{i.sub}</span>}
                  </span>
                  {idx === active && <span className="text-xs text-indigo-500">↵</span>}
                </button>
              </div>
            )
          })}
        </div>
        <div className="flex items-center gap-4 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          <span><kbd className="font-sans">↑↓</kbd> move</span>
          <span><kbd className="font-sans">↵</kbd> open</span>
          <span className="ml-auto">Tip: press <kbd className="rounded border border-slate-300 bg-white px-1">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1">K</kbd> anywhere</span>
        </div>
      </div>
    </div>
  )
}
