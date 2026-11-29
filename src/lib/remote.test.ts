import { describe, expect, it } from 'vitest'
import { fromCustomerRow, fromOrderRow, fromPaymentRow, toCustomerRow, toOrderRow, toPaymentRow } from './remote'
import { buildSeed } from './seed'
import { uid } from './id'

describe('cloud row mapping', () => {
  const seed = buildSeed()

  it('round-trips every seed customer, order and payment', () => {
    for (const c of seed.customers) expect(fromCustomerRow(toCustomerRow(c))).toEqual({ ...c, managedBy: '' })
    const managed = { ...seed.customers[0], managedBy: 'Owner@Example.com' }
    expect(toCustomerRow(managed).managed_by).toBe('owner@example.com')
    expect(fromCustomerRow(toCustomerRow(managed)).managedBy).toBe('owner@example.com')
    expect(toCustomerRow({ ...managed, managedBy: '' }).managed_by).toBeNull()
    for (const o of seed.orders) expect(fromOrderRow(toOrderRow(o))).toEqual(o)
    for (const p of seed.payments) expect(fromPaymentRow(toPaymentRow(p))).toEqual(p)
  })

  it('uses snake_case column names', () => {
    const row = toCustomerRow(seed.customers[0])
    expect(Object.keys(row)).toEqual(expect.arrayContaining(['credit_limit', 'grace_period_days', 'contact_person', 'created_at']))
    expect(toPaymentRow(seed.payments[0])).toHaveProperty('customer_id', seed.payments[0].customerId)
  })

  it('accepts numeric columns returned as strings and timestamps', () => {
    const c = fromCustomerRow({ ...toCustomerRow(seed.customers[0]), credit_limit: '125000.50', created_at: '2026-01-02T00:00:00+00:00' })
    expect(c.creditLimit).toBe(125000.5)
    expect(c.createdAt).toBe('2026-01-02')
    const p = fromPaymentRow({ ...toPaymentRow(seed.payments[0]), amount: '999.99', allocations: [{ orderId: 'x', amount: '10.5' as unknown as number }] })
    expect(p.amount).toBe(999.99)
    expect(p.allocations[0].amount).toBe(10.5)
  })

  it('uid() produces RFC 4122 v4 UUIDs (uuid primary keys)', () => {
    for (let i = 0; i < 20; i++) expect(uid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})
