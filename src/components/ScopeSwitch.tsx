import { useMemo } from 'react'
import { inScope, memberName, type Scope } from '../lib/scope'
import { useStore } from '../lib/store'
import { cx } from './ui'

/** "Whose customers am I looking at?" — only shown in cloud (multi-user) mode. */
export default function ScopeSwitch({ variant }: { variant: 'dark' | 'light' }) {
  const { mode, scope, setScope, allSummaries, members, me } = useStore()
  const options = useMemo(() => {
    const count = (sc: Scope) => allSummaries.filter((s) => inScope(s.customer, sc, me)).length
    const others = members.map((m) => m.email.toLowerCase()).filter((e) => e !== me)
    // include managers that are no longer on the team, so their customers stay reachable
    for (const s of allSummaries) {
      const e = (s.customer.managedBy ?? '').toLowerCase()
      if (e && e !== me && !others.includes(e)) others.push(e)
    }
    const opts: { value: Scope; label: string }[] = [
      { value: 'mine', label: `My customers (${count('mine')})` },
      { value: 'all', label: `All customers (${allSummaries.length})` },
      ...others.sort().map((e) => ({ value: `member:${e}` as Scope, label: `${memberName(e)}'s customers (${count(`member:${e}`)})` })),
    ]
    const un = count('unassigned')
    if (un > 0 || scope === 'unassigned') opts.push({ value: 'unassigned', label: `Unassigned (${un})` })
    return opts
  }, [allSummaries, members, me, scope])

  if (mode !== 'cloud') return null
  const current = options.find((o) => o.value === scope) ?? options[0]
  return (
    <label className={cx('relative flex items-center gap-2 rounded-lg text-sm', variant === 'dark' ? 'bg-white/5 px-3 py-2 text-slate-200 ring-1 ring-white/10' : 'bg-indigo-50 px-3 py-2 text-indigo-900 ring-1 ring-indigo-200')}>
      <span className={cx('text-[11px] font-semibold uppercase tracking-wide', variant === 'dark' ? 'text-slate-500' : 'text-indigo-500')}>View</span>
      <span className="min-w-0 flex-1 truncate font-medium">{current?.label}</span>
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 opacity-70" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" /></svg>
      <select
        aria-label="Whose customers to show"
        data-testid="scope-switch"
        value={current?.value}
        onChange={(e) => setScope(e.target.value as Scope)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  )
}
