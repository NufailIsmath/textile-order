import type { Customer } from './types'

/** Which customers the current view shows. */
export type Scope = 'mine' | 'all' | 'unassigned' | `member:${string}`

const norm = (e?: string) => (e ?? '').trim().toLowerCase()

export function inScope(c: Customer, scope: Scope, me: string): boolean {
  if (scope === 'all') return true
  if (scope === 'unassigned') return !norm(c.managedBy)
  if (scope === 'mine') return norm(c.managedBy) === norm(me) && norm(me) !== ''
  return norm(c.managedBy) === norm(scope.slice('member:'.length))
}

/** Short display name for a team member's email. */
export function memberName(email: string | undefined, me?: string): string {
  const e = norm(email)
  if (!e) return 'Unassigned'
  if (me && e === norm(me)) return 'Me'
  return e.split('@')[0]
}
