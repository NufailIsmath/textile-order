import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import type { LimitStatus, OrderStatus } from '../lib/calc'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'dangerGhost'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm focus-visible:outline-indigo-600',
  secondary: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 shadow-sm focus-visible:outline-indigo-600',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm focus-visible:outline-red-600',
  ghost: 'text-slate-600 hover:bg-slate-100 focus-visible:outline-indigo-600',
  dangerGhost: 'text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:outline-red-600',
}

/* ---------------------------------- Icons ---------------------------------- */

export function StatusIcon({ status, className = 'h-3.5 w-3.5' }: { status: LimitStatus; className?: string }) {
  // Distinct shapes per status so the state is readable without colour.
  if (status === 'exceeded')
    return (
      <svg viewBox="0 0 20 20" className={cx('shrink-0', className)} fill="currentColor" aria-hidden>
        <path fillRule="evenodd" d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.6A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.8L8.5 2.6ZM10 7a.8.8 0 0 0-.8.8v3.5a.8.8 0 0 0 1.6 0V7.8A.8.8 0 0 0 10 7Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" />
      </svg>
    )
  if (status === 'warning')
    return (
      <svg viewBox="0 0 20 20" className={cx('shrink-0', className)} fill="currentColor" aria-hidden>
        <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-4.5a.9.9 0 0 0-.9.9v4a.9.9 0 0 0 1.8 0v-4a.9.9 0 0 0-.9-.9Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" />
      </svg>
    )
  return (
    <svg viewBox="0 0 20 20" className={cx('shrink-0', className)} fill="currentColor" aria-hidden>
      <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.9a.75.75 0 0 0-1.22-.87l-3.24 4.53-1.6-1.6a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.1l3.73-5.27Z" clipRule="evenodd" />
    </svg>
  )
}

/* ---------------------------------- Toasts --------------------------------- */

type Toast = { id: number; text: string; tone: 'success' | 'warning' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cx('toast-in pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ring-1', t.tone === 'warning' ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-slate-900 text-white ring-slate-800')}>
            <StatusIcon status={t.tone === 'warning' ? 'warning' : 'ok'} className={cx('h-5 w-5', t.tone === 'warning' ? 'text-amber-600' : 'text-emerald-400')} />
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

export function Button({ variant = 'primary', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
        VARIANTS[variant],
        className,
      )}
    />
  )
}

export function Card({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('rounded-xl bg-white shadow-sm ring-1 ring-slate-200', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx(bodyClass ?? 'p-5')}>{children}</div>
    </section>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/**
 * A money string such as "LKR 1,922,100.00" with the currency code shown smaller,
 * so long amounts fit narrow phone cards. Non-money values render unchanged.
 */
export function Amount({ value, className, compact }: { value: ReactNode; className?: string; compact?: boolean }) {
  if (typeof value !== 'string') return <>{value}</>
  const m = value.match(/^(-?)\s*([A-Z]{3}|[^\d\s-]{1,3})\s?(-?[\d.,\s]+)$/)
  if (!m) return <span className={className}>{value}</span>
  const [, minus, code, num] = m
  const shown = compact ? compactNumber(num) : num
  const isShort = shown !== num
  return (
    <span className={cx('inline-flex flex-wrap items-baseline gap-x-1', className)} title={isShort ? value : undefined} aria-label={isShort ? value : undefined} data-full={isShort ? value : undefined}>
      <span className="text-[0.6em] font-medium opacity-70">{code}</span>
      <span className="[overflow-wrap:anywhere]">{minus}{shown}</span>
    </span>
  )
}

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 })
/** "71,117,700.00" → "71.1M" for amounts of a million or more; smaller amounts are left as they are. */
export function compactNumber(num: string): string {
  const n = Number(num.replace(/[,\s]/g, ''))
  if (!Number.isFinite(n) || Math.abs(n) < 1_000_000) return num
  return COMPACT.format(n)
}

/** Mobile font size for a stat value, shrinking long amounts so they stay inside the card. */
function statSize(value: ReactNode): string {
  const len = typeof value === 'string' ? value.replace(/^[^\d-]+/, '').length : typeof value === 'number' ? String(value).length : 0
  if (len <= 9) return 'text-xl'
  if (len <= 12) return 'text-lg'
  if (len <= 15) return 'text-base'
  return 'text-sm'
}

export function StatCard({ label, value, hint, tone = 'default', icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'red' | 'amber' | 'green'; icon?: ReactNode }) {
  const tones = {
    default: 'text-slate-900',
    red: 'text-red-600',
    amber: 'text-amber-600',
    green: 'text-emerald-600',
  }
  const accents = { default: '', red: 'border-l-4 border-l-red-500', amber: 'border-l-4 border-l-amber-400', green: '' }
  return (
    <div className={cx('min-w-0 overflow-hidden rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5', accents[tone])}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 sm:text-xs">{label}</p>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <p data-testid="stat-value" className={cx('mt-1.5 min-w-0 leading-tight font-semibold tabular sm:mt-2 sm:text-2xl', statSize(value), tones[tone])}>
        <Amount value={value} compact />
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

const LIMIT_STYLES: Record<LimitStatus, { badge: string; bar: string; label: string }> = {
  ok: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', bar: 'bg-emerald-500', label: 'Within limit' },
  warning: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/30', bar: 'bg-amber-500', label: 'Near limit' },
  exceeded: { badge: 'bg-red-600 text-white ring-red-700', bar: 'bg-red-600', label: 'Limit exceeded' },
}

export function LimitBadge({ status }: { status: LimitStatus }) {
  const s = LIMIT_STYLES[status]
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset', s.badge)} data-limit-status={status}>
      <StatusIcon status={status} />
      {s.label}
    </span>
  )
}

export function UsageMeter({ pct, status, compact }: { pct: number; status: LimitStatus; compact?: boolean }) {
  const shown = Number.isFinite(pct) ? pct : 100
  return (
    <div className={cx('flex items-center gap-2', compact ? 'min-w-[110px]' : 'w-full')}>
      <div
        className={cx('relative flex-1 overflow-hidden rounded-full bg-slate-100', compact ? 'h-1.5' : 'h-2.5')}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shown)}
        aria-label="Credit limit usage"
      >
        <div className={cx('h-full rounded-full transition-all', LIMIT_STYLES[status].bar, status === 'exceeded' && 'bar-striped')} style={{ width: `${Math.min(100, shown)}%` }} />
      </div>
      <span className={cx('tabular text-xs font-medium', status === 'exceeded' ? 'text-red-600' : status === 'warning' ? 'text-amber-700' : 'text-slate-600')}>
        {Number.isFinite(pct) ? `${Math.round(pct)}%` : '∞'}
      </span>
    </div>
  )
}

const ORDER_STYLES: Record<OrderStatus, string> = {
  Paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  'Partially paid': 'bg-sky-50 text-sky-700 ring-sky-600/20',
  'In grace': 'bg-slate-100 text-slate-700 ring-slate-500/20',
  Overdue: 'bg-red-600 text-white ring-red-700',
}

/** Owner-facing wording for each order status. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  Paid: 'Paid',
  'Partially paid': 'Partially paid',
  'In grace': 'In grace period',
  Overdue: 'Grace period exceeded',
}

const ClockAlert = () => (
  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden>
    <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-12.25a.75.75 0 0 0-1.5 0V10c0 .2.08.39.22.53l2.5 2.5a.75.75 0 1 0 1.06-1.06l-2.28-2.28V5.75Z" clipRule="evenodd" />
  </svg>
)

export function OrderStatusBadge({ status, daysToDue }: { status: OrderStatus; daysToDue?: number }) {
  let extra = ''
  if (daysToDue !== undefined && status !== 'Paid') {
    extra = daysToDue < 0 ? `${-daysToDue}d late` : daysToDue === 0 ? 'due today' : `${daysToDue}d left`
  }
  return (
    <span className="relative inline-flex flex-col items-start gap-0.5">
      <span
        data-order-status={status}
        className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', ORDER_STYLES[status])}
      >
        {status === 'Overdue' && <ClockAlert />}
        {STATUS_LABEL[status]}
        {extra && <span className="sr-only"> · {extra}</span>}
      </span>
      {extra && (
        <span aria-hidden className={cx('pl-2 text-[11px] font-medium', status === 'Overdue' ? 'text-red-700' : 'text-slate-500')}>
          {extra}
        </span>
      )}
    </span>
  )
}

/** Customer-level flag: at least one order is past its grace period. */
export function GraceExceededBadge({ orders, days }: { orders: number; days?: number }) {
  if (orders <= 0) return null
  return (
    <span
      data-testid="grace-exceeded"
      title={`${orders} order${orders === 1 ? '' : 's'} past the grace period${days ? ` · oldest ${days} days late` : ''}`}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white ring-1 ring-inset ring-red-700"
    >
      <ClockAlert />
      Grace period exceeded{orders > 1 ? ` (${orders})` : ''}
    </span>
  )
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,select,textarea')?.focus(), 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-start sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx('flex max-h-[calc(100dvh-1.5rem)] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-h-[calc(100dvh-4rem)] sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-indigo-600 cursor-pointer" aria-label="Close">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:rounded-b-2xl sm:px-6 [&>button]:flex-1 sm:[&>button]:flex-none">{footer}</div>}
      </div>
    </div>
  )
}

const inputCls =
  'block w-full rounded-lg border-0 bg-white px-3 py-2.5 text-base text-slate-900 sm:py-2 sm:text-sm shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600'

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      {children(id)}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, className)} />
}
export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, 'pr-8', className)} />
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={2} {...p} className={cx(inputCls, className)} />
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-400">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.6}><path d="M3 7h18M3 12h18M3 17h10" strokeLinecap="round" /></svg>
      </div>
      <p className="font-medium text-slate-900">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-slate-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Wide tables scroll horizontally; the first column stays pinned so the owner always sees whose row it is. */
export function Table({ children, sticky = true }: { children: ReactNode; sticky?: boolean }) {
  return (
    <div className="scroll-x relative overflow-x-auto">
      <table className={cx('min-w-full divide-y divide-slate-200 text-sm', sticky && 'tbl-sticky')}>{children}</table>
    </div>
  )
}
export function Th({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) {
  return <th scope="col" className={cx('whitespace-nowrap bg-slate-50 px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500', right ? 'text-right' : 'text-left', className)}>{children}</th>
}
export function Td({ children, right, className, ...rest }: { children?: ReactNode; right?: boolean; className?: string; colSpan?: number }) {
  return <td {...rest} className={cx('whitespace-nowrap px-3 py-3', right && 'text-right tabular', className)}>{children}</td>
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[] }) {
  return (
    <div className="no-print flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer',
            value === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function ConfirmButton({
  onConfirm,
  children,
  message,
  title,
  confirmLabel,
  requireText,
  extra,
  ...rest
}: {
  onConfirm: () => void
  message: ReactNode
  children: ReactNode
  /** Heading of the confirmation popup (default "Are you sure?"). */
  title?: string
  /** Label of the confirming button (defaults to the trigger's text). */
  confirmLabel?: string
  /** If set, the person must type this word (e.g. DELETE) before confirming. */
  requireText?: string
  /** Extra content inside the popup, e.g. a "Download backup first" button. */
  extra?: ReactNode
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'title'> & { variant?: Variant; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const label = confirmLabel ?? (typeof children === 'string' ? children : 'Confirm')
  const ok = !requireText || typed.trim().toUpperCase() === requireText.toUpperCase()
  const danger = rest.variant === 'danger' || rest.variant === 'dangerGhost' || !!requireText
  const close = () => setOpen(false)
  return (
    <>
      <Button
        {...rest}
        onClick={(e) => {
          e.stopPropagation()
          setTyped('')
          setOpen(true)
        }}
      >
        {children}
      </Button>
      {open && (
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="contents">
          <Modal
            open
            onClose={close}
            title={title ?? 'Are you sure?'}
            footer={
              <>
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button
                  variant={danger ? 'danger' : 'primary'}
                  disabled={!ok}
                  data-testid="confirm-action"
                  onClick={() => {
                    close()
                    onConfirm()
                  }}
                >
                  {label}
                </Button>
              </>
            }
          >
            <div className="space-y-4 text-sm text-slate-700">
              <div className="flex gap-3">
                {danger && (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-100 text-red-600" aria-hidden>
                    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><path fillRule="evenodd" d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.6A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.8L8.5 2.6ZM10 7a.8.8 0 0 0-.8.8v3.5a.8.8 0 0 0 1.6 0V7.8A.8.8 0 0 0 10 7Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" /></svg>
                  </span>
                )}
                <div className="pt-1.5">{message}</div>
              </div>
              {extra}
              {requireText && (
                <Field label={`Type ${requireText} to confirm`}>
                  {(id) => <Input id={id} value={typed} autoComplete="off" autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && (close(), onConfirm())} />}
                </Field>
              )}
            </div>
          </Modal>
        </span>
      )}
    </>
  )
}

/** Mobile-first list of tappable cards (use instead of a wide table below the md breakpoint). */
export function CardList({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cx('divide-y divide-slate-100 md:hidden', className)}>{children}</ul>
}

/** Order number, with an "Opening balance" tag for old balances brought forward. */
export function OrderNo({ orderNo, className }: { orderNo: string; className?: string }) {
  const opening = orderNo.startsWith('OB-')
  return (
    <span className={cx('inline-flex flex-wrap items-center gap-1.5', className)}>
      {orderNo}
      {opening && <span data-testid="opening-tag" className="rounded bg-violet-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-violet-700 ring-1 ring-inset ring-violet-200">Opening balance</span>}
    </span>
  )
}
