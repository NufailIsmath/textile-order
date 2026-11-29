import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useStore } from '../lib/store'
import { ToastProvider, cx } from './ui'

const I = (d: string) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)
const NAV: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/', label: 'Dashboard', icon: I('M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10') },
  { to: '/customers', label: 'Customers', icon: I('M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74') },
  { to: '/orders', label: 'Orders', icon: I('M6 2h12l2 5H4l2-5ZM4 7h16v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7ZM9 11h6') },
  { to: '/payments', label: 'Payments', icon: I('M2 6h20v12H2zM2 10h20M6 15h4') },
  { to: '/reports', label: 'Reports', icon: I('M4 20V10M10 20V4M16 20v-7M22 20H2') },
  { to: '/settings', label: 'Settings', icon: I('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z') },
]

export default function Layout() {
  const [open, setOpen] = useState(false)
  const { data, summaries, storageWarning, mode, cloud, saving, loading } = useStore()
  const loc = useLocation()
  const alerts = summaries.filter((s) => s.limitStatus === 'exceeded' || s.overdueOrders > 0).length
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const nav = (
    <nav className="flex flex-col gap-1 px-3" aria-label="Main">
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/'}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400', isActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white')
          }
        >
          {n.icon}
          <span className="flex-1">{n.label}</span>
          {n.to === '/customers' && alerts > 0 && (
            <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white" title={`${alerts} customers need attention`} aria-label={`${alerts} customers need attention`}>{alerts}</span>
          )}
        </NavLink>
      ))}
    </nav>
  )
  const brand = (
    <div className="flex items-center gap-2.5 px-6 py-5">
      <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M4 6c4 0 4 4 8 4s4-4 8-4M4 12c4 0 4 4 8 4s4-4 8-4M4 18c4 0 4-2 8-2" strokeLinecap="round" /></svg>
      </div>
      <div className="leading-tight">
        <p className="text-sm font-bold text-white">{data.settings.businessName}</p>
        <p className="text-[11px] text-slate-400">Orders & payments</p>
      </div>
    </div>
  )

  const account =
    mode === 'cloud' && cloud ? (
      <div className="mt-auto border-t border-slate-800 px-4 py-4" data-testid="account-box">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-500/20 text-xs font-bold uppercase text-indigo-200">{cloud.email.slice(0, 1)}</div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-xs font-medium text-white" title={cloud.email}>{cloud.email}</p>
            <p className="text-[11px] capitalize text-slate-400">{cloud.role}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400" role="status" data-testid="sync-status">
            <span className={cx('h-2 w-2 rounded-full', saving > 0 ? 'animate-pulse bg-amber-400' : storageWarning ? 'bg-red-500' : 'bg-emerald-500')} aria-hidden />
            {saving > 0 ? 'Saving…' : storageWarning ? 'Not saved' : 'Saved to cloud'}
          </span>
          <button onClick={cloud.signOut} className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer">Sign out</button>
        </div>
      </div>
    ) : (
      <p className="mt-auto px-6 py-4 text-[11px] text-slate-500">Data is saved in this browser. Back it up from Settings.</p>
    )

  return (
    <ToastProvider>
    <div className="min-h-full lg:pl-64">
      {/* desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-slate-900 lg:flex">
        {brand}
        {nav}
        {account}
      </aside>

      {/* mobile top bar */}
      <div className="no-print sticky top-0 z-30 flex items-center gap-3 bg-slate-900 px-4 py-3 lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer" aria-label="Open menu">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2}><path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" /></svg>
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{data.settings.businessName}</span>
        {alerts > 0 && (
          <NavLink to="/customers" className="flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white" aria-label={`${alerts} customers need attention`}>
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.6A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.8L8.5 2.6ZM10 7a.8.8 0 0 0-.8.8v3.5a.8.8 0 0 0 1.6 0V7.8A.8.8 0 0 0 10 7Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" /></svg>
            {alerts}
          </NavLink>
        )}
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-slate-900 shadow-2xl">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer" aria-label="Close menu">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg>
            </button>
            {brand}{nav}
            {account}
          </aside>
        </div>
      )}

      <main key={loc.pathname} className="print-full mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {storageWarning && (
          <div role="alert" className="no-print mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-300">{storageWarning}</div>
        )}
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-24 text-sm text-slate-500" role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            Loading your data…
          </div>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
    </ToastProvider>
  )
}
