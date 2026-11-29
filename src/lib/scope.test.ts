import { describe, expect, it } from 'vitest'
import { inScope, memberName } from './scope'
import type { Customer } from './types'

const c = (managedBy?: string): Customer => ({ id: 'x', name: 'X', contactPerson: '', phone: '', email: '', address: '', creditLimit: 0, gracePeriodDays: 30, notes: '', createdAt: '2026-01-01', managedBy })
const ME = 'owner.a@example.com'

describe('customer scope', () => {
  it('mine = managed by me (case-insensitive)', () => {
    expect(inScope(c('Owner.A@Example.com'), 'mine', ME)).toBe(true)
    expect(inScope(c('b@example.com'), 'mine', ME)).toBe(false)
    expect(inScope(c(''), 'mine', ME)).toBe(false)
    expect(inScope(c(undefined), 'mine', '')).toBe(false)
  })
  it('all, unassigned and a specific member', () => {
    expect(inScope(c('b@example.com'), 'all', ME)).toBe(true)
    expect(inScope(c(''), 'unassigned', ME)).toBe(true)
    expect(inScope(c(undefined), 'unassigned', ME)).toBe(true)
    expect(inScope(c('b@example.com'), 'unassigned', ME)).toBe(false)
    expect(inScope(c('B@example.com'), 'member:b@example.com', ME)).toBe(true)
    expect(inScope(c(ME), 'member:b@example.com', ME)).toBe(false)
  })
  it('memberName', () => {
    expect(memberName(ME, ME)).toBe('Me')
    expect(memberName('muhammad.s@gmail.com', ME)).toBe('muhammad.s')
    expect(memberName('', ME)).toBe('Unassigned')
  })
})
