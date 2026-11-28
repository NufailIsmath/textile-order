import type { ISODate } from './types'

export function toISO(d: Date): ISODate {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function today(): ISODate {
  return toISO(new Date())
}

function parse(d: ISODate): number {
  const [y, m, day] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, day)
}

export function addDays(d: ISODate, days: number): ISODate {
  const t = new Date(parse(d) + days * 86_400_000)
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

/** b - a in whole days */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parse(b) - parse(a)) / 86_400_000)
}

export function formatDate(d: ISODate): string {
  if (!d) return '—'
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}
