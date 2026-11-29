import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import CommandPalette, { type PaletteAction } from './CommandPalette'
import ScopeSwitch from './ScopeSwitch'
import { OrderForm, PaymentForm } from './forms'
import { Icons } from './icons'
import { ToastProvider, cx } from './ui'

type NavItem = { to: string; label: string; icon: keyof typeof Icons; badge?: { count: number; label: string } }

const SIDEBAR_KEY = 'vfashion:sidebar-collapsed'
const readCollapsed = () => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

export default function Layout() {
  const { data, summaries, storageWarning, mode, cloud, saving, loading } = useStore()
  const loc = useLocation()
  const navigate = useNavigate()
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [palette, setPalette] = useState(false)
  const [orderOpen, setOrderOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [fab, setFab] = useState(false)

  const attention = summaries.filter((s) => s.limitStatus === 'exceeded' || s.overdueOrders > 0).length
  const overdueOrders = summaries.reduce((n, s) => n + s.overdueOrders, 0)

  const groups: { title: string; items: NavItem[] }[] = [
    { title: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: 'dashboard' }] },
    {
      title: 'Sales',
      items: [
        { to: '/customers', label: 'Customers', icon: 'customers', badge: { count: attention, label: `${attention} customers need attention` } },
        { to: '/orders', label: 'Orders', icon: 'orders', badge: { count: overdueOrders, label: `${overdueOrders} orders past grace period` } },
        { to: '/payments', label: 'Payments', icon: 'payments' },
      ],
    },
    { title: 'Insights', items: [{ to: '/reports', label: 'Reports', icon: 'reports' }] },
  ]
  const settingsItem: NavItem = { to: '/settings', label: 'Settings', icon: 'settings' }

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1')
      } catch {
        /* ignore */
      }
      return !c
    })

  // keyboard shortcuts: Ctrl/⌘+K or "/" opens search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '')
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setPalette((p) => !p)
      } else if (e.key === '/' && !typing && !document.querySelector('[role="dialog"]')) {
        e.preventDefault()
        setPalette(true)
      } else if (e.key === 'Escape') setDrawer(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => setDrawer(false), [loc.pathname])

  const actions = useMemo<PaletteAction[]>(
    () => [
      { id: 'a-order', label: 'New order', icon: Icons.plus('h-4 w-4'), run: () => setOrderOpen(true) },
      { id: 'a-pay', label: 'Record payment', icon: Icons.cash('h-4 w-4'), run: () => setPayOpen(true) },
      { id: 'a-cust', label: 'New customer', icon: Icons.userPlus('h-4 w-4'), run: () => navigate('/customers?new=1') },
    ],
    [navigate],
  )
  const closePalette = useCallback(() => setPalette(false), [])

  /* --------------------------------- pieces --------------------------------- */

  const link = (n: NavItem, compact: boolean) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.to === '/'}
      title={compact ? n.label : undefined}
      aria-label={compact ? n.label : undefined}
      className={({ isActive }) =>
        cx(
          'group relative flex items-center gap-3 rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400',
          compact ? 'h-10 justify-center' : 'px-3 py-2',
          isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={cx('absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-400 transition-opacity', isActive ? 'opacity-100' : 'opacity-0')} aria-hidden />
          <span className={cx(isActive ? 'text-indigo-300' : 'text-slate-500 group-hover:text-slate-300')}>{Icons[n.icon]()}</span>
          {!compact && <span className="flex-1">{n.label}</span>}
          {n.badge && n.badge.count > 0 &&
            (compact ? (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500 ring-2 ring-slate-900" aria-label={n.badge.label} />
            ) : (
              <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-300 ring-1 ring-inset ring-red-500/30" title={n.badge.label} aria-label={n.badge.label}>
                {n.badge.count}
              </span>
            ))}
        </>
      )}
    </NavLink>
  )

  const brand = (compact: boolean) => (
    <div className={cx('flex items-center gap-3', compact ? 'justify-center px-2 py-5' : 'px-5 py-5')}>
      <img src="./vfashion-logo.jpg" alt="VFashion logo" className="h-10 w-10 shrink-0 rounded-xl ring-1 ring-white/10" />
      {!compact && (
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-bold tracking-tight text-white">{data.settings.businessName}</p>
          <p className="text-[11px] text-slate-400">Orders & payments</p>
        </div>
      )}
    </div>
  )

  const account = (compact: boolean) =>
    mode === 'cloud' && cloud ? (
      <div className={cx('rounded-xl bg-white/5 ring-1 ring-white/10', compact ? 'p-2' : 'p-3')} data-testid="account-box">
        <div className={cx('flex items-center gap-2.5', compact && 'justify-center')}>
          <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-500/25 text-xs font-bold uppercase text-indigo-200" title={compact ? cloud.email : undefined}>
            {cloud.email.slice(0, 1)}
            <span className={cx('absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-slate-900', saving > 0 ? 'animate-pulse bg-amber-400' : storageWarning ? 'bg-red-500' : 'bg-emerald-500')} aria-hidden />
          </div>
          {!compact && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-xs font-medium text-white" title={cloud.email}>{cloud.email}</p>
              <p className="text-[11px] capitalize text-slate-400">{cloud.role}</p>
            </div>
          )}
        </div>
        {!compact && (
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            <span className="text-[11px] text-slate-400" role="status" data-testid="sync-status">
              {saving > 0 ? 'Saving…' : storageWarning ? 'Not saved' : 'Saved to cloud'}
            </span>
            <button onClick={cloud.signOut} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer">
              {Icons.logout('h-3.5 w-3.5')}Sign out
            </button>
          </div>
        )}
      </div>
    ) : compact ? null : (
      <p className="rounded-xl bg-white/5 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400 ring-1 ring-white/10">Data is saved in this browser. Back it up from Settings.</p>
    )

  const sidebarBody = (compact: boolean, inDrawer = false) => (
    <>
      {brand(compact)}
      <div className={cx('space-y-2', compact ? 'px-2' : 'px-3')}>
        <button
          onClick={() => setPalette(true)}
          className={cx('flex w-full items-center gap-2 rounded-lg bg-white/5 text-sm text-slate-400 ring-1 ring-white/10 transition-colors hover:bg-white/10 hover:text-white cursor-pointer', compact ? 'h-10 justify-center' : 'px-3 py-2')}
          aria-label="Search"
          title={compact ? 'Search (Ctrl+K)' : undefined}
        >
          {Icons.search('h-4 w-4')}
          {!compact && (
            <>
              <span className="flex-1 text-left">Search…</span>
              <kbd className="rounded border border-white/15 px-1.5 text-[10px] font-medium text-slate-400">Ctrl K</kbd>
            </>
          )}
        </button>
        <button
          onClick={() => {
            setDrawer(false)
            setOrderOpen(true)
          }}
          className={cx('flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 text-sm font-semibold text-white shadow-sm shadow-indigo-950 transition-colors hover:bg-indigo-500 cursor-pointer', compact ? 'h-10' : 'px-3 py-2')}
          aria-label="Quick new order"
          title={compact ? 'New order' : undefined}
        >
          {Icons.plus('h-4 w-4')}
          {!compact && 'New order'}
        </button>
        {!compact && <ScopeSwitch variant="dark" />}
      </div>
      <nav className={cx('mt-4 flex-1 overflow-y-auto', compact ? 'px-2' : 'px-3')} aria-label="Main">
        {groups.map((g) => (
          <div key={g.title} className="mb-4">
            {compact ? <div className="mx-auto mb-2 h-px w-6 bg-white/10" /> : <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">{g.title}</p>}
            <div className="space-y-0.5">{g.items.map((n) => link(n, compact))}</div>
          </div>
        ))}
      </nav>
      <div className={cx('space-y-2 border-t border-white/10 py-3', compact ? 'px-2' : 'px-3')}>
        {link(settingsItem, compact)}
        {account(compact)}
        {!inDrawer && (
          <button
            onClick={toggleCollapsed}
            className={cx('flex w-full items-center gap-2 rounded-lg py-1.5 text-[11px] font-medium text-slate-500 hover:bg-white/5 hover:text-slate-300 cursor-pointer', compact ? 'justify-center' : 'px-3')}
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            title={compact ? 'Expand sidebar' : undefined}
          >
            {compact ? Icons.expand('h-4 w-4') : <>{Icons.collapse('h-4 w-4')} Collapse</>}
          </button>
        )}
      </div>
    </>
  )

  const tabs: NavItem[] = [groups[0].items[0], ...groups[1].items, groups[2].items[0]]

  return (
    <ToastProvider>
      <div className={cx('min-h-dvh lg:grid', collapsed ? 'lg:grid-cols-[76px_1fr]' : 'lg:grid-cols-[264px_1fr]')}>
        {/* desktop sidebar: the column stretches with the page, the inner panel sticks to the viewport */}
        <div className="no-print hidden bg-slate-950 lg:block" data-testid="sidebar">
          <aside className="sticky top-0 flex h-dvh flex-col bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950">{sidebarBody(collapsed)}</aside>
        </div>

        <div className="min-w-0">
          {/* mobile top bar */}
          <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-white/10 bg-slate-900/95 px-3 py-2.5 backdrop-blur lg:hidden">
            <button onClick={() => setDrawer(true)} className="rounded-lg p-2 text-slate-300 hover:bg-white/10 cursor-pointer" aria-label="Open menu">
              {Icons.menu('h-5 w-5')}
            </button>
            <img src="./vfashion-logo.jpg" alt="" className="h-7 w-7 rounded-md" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{data.settings.businessName}</span>
            <button onClick={() => setPalette(true)} className="rounded-lg p-2 text-slate-300 hover:bg-white/10 cursor-pointer" aria-label="Search">
              {Icons.search('h-5 w-5')}
            </button>
            {attention > 0 && (
              <NavLink to="/customers" className="flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white" aria-label={`${attention} customers need attention`}>
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.6A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.8L8.5 2.6ZM10 7a.8.8 0 0 0-.8.8v3.5a.8.8 0 0 0 1.6 0V7.8A.8.8 0 0 0 10 7Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" /></svg>
                {attention}
              </NavLink>
            )}
          </header>

          {mode === 'cloud' && (
            <div className="no-print sticky top-[57px] z-20 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur lg:hidden">
              <ScopeSwitch variant="light" />
            </div>
          )}

          {/* mobile drawer */}
          {drawer && (
            <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setDrawer(false)} />
              <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-slate-900 shadow-2xl">
                <button onClick={() => setDrawer(false)} className="absolute right-3 top-5 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer" aria-label="Close menu">
                  {Icons.close('h-5 w-5')}
                </button>
                {sidebarBody(false, true)}
              </aside>
            </div>
          )}

          <main key={loc.pathname} className="print-full mx-auto max-w-7xl px-4 pt-6 pb-40 sm:px-6 lg:px-8 lg:py-8">
            {storageWarning && <div role="alert" className="no-print mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-300">{storageWarning}</div>}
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

        {/* mobile bottom tab bar */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Quick navigation">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) => cx('relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium', isActive ? 'text-indigo-600' : 'text-slate-500')}
            >
              {Icons[t.icon]('h-5 w-5')}
              {t.label}
              {t.badge && t.badge.count > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" aria-label={t.badge.label} />}
            </NavLink>
          ))}
        </nav>

        {/* mobile quick-add button + action sheet */}
        <button
          onClick={() => setFab(true)}
          className="no-print fixed right-4 z-30 grid h-14 w-14 place-items-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-900/30 transition-transform active:scale-95 lg:hidden cursor-pointer"
          style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}
          aria-label="Quick add"
        >
          {Icons.plus('h-6 w-6')}
        </button>
        {fab && (
          <div className="no-print fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-sm lg:hidden" role="dialog" aria-modal="true" aria-label="Quick add" onClick={() => setFab(false)}>
            <div className="w-full rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" aria-hidden />
              <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Quick add</p>
              {[
                { label: 'New order', sub: 'Record a sale for a customer', icon: Icons.plus('h-5 w-5'), run: () => setOrderOpen(true) },
                { label: 'Record payment', sub: 'Money received + breakdown', icon: Icons.cash('h-5 w-5'), run: () => setPayOpen(true) },
                { label: 'New customer', sub: 'Set limit and grace period', icon: Icons.userPlus('h-5 w-5'), run: () => navigate('/customers?new=1') },
              ].map((a) => (
                <button
                  key={a.label}
                  onClick={() => {
                    setFab(false)
                    a.run()
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-slate-50 active:bg-slate-100 cursor-pointer"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">{a.icon}</span>
                  <span>
                    <span className="block font-semibold text-slate-900">{a.label}</span>
                    <span className="block text-xs text-slate-500">{a.sub}</span>
                  </span>
                </button>
              ))}
              <button onClick={() => setFab(false)} className="mt-2 w-full rounded-xl bg-slate-100 py-3 text-sm font-semibold text-slate-700 cursor-pointer">Cancel</button>
            </div>
          </div>
        )}

        <CommandPalette open={palette} onClose={closePalette} actions={actions} />
        {orderOpen && <OrderForm open onClose={() => setOrderOpen(false)} />}
        {payOpen && <PaymentForm open onClose={() => setPayOpen(false)} />}
      </div>
    </ToastProvider>
  )
}
