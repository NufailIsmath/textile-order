import type { ReactNode } from 'react'

const I = (d: string, cls = 'h-5 w-5') => (
  <svg viewBox="0 0 24 24" className={`${cls} shrink-0`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)

export const Icons: Record<string, (cls?: string) => ReactNode> = {
  dashboard: (c) => I('M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10', c),
  customers: (c) => I('M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74', c),
  orders: (c) => I('M6 2h12l2 5H4l2-5ZM4 7h16v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7ZM9 11h6', c),
  payments: (c) => I('M2 6h20v12H2zM2 10h20M6 15h4', c),
  reports: (c) => I('M4 20V10M10 20V4M16 20v-7M22 20H2', c),
  settings: (c) =>
    I(
      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
      c,
    ),
  search: (c) => I('M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z', c),
  plus: (c) => I('M12 5v14M5 12h14', c),
  menu: (c) => I('M4 6h16M4 12h16M4 18h16', c),
  collapse: (c) => I('M15 18l-6-6 6-6M20 4v16', c),
  expand: (c) => I('M9 18l6-6-6-6M4 4v16', c),
  cash: (c) => I('M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', c),
  userPlus: (c) => I('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6', c),
  logout: (c) => I('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', c),
  close: (c) => I('M18 6 6 18M6 6l12 12', c),
}
