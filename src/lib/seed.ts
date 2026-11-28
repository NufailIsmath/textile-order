import { autoAllocate, orderView } from './calc'
import { addDays, today } from './dates'
import { uid } from './id'
import type { Customer, Data, Order, Payment, PaymentMethod, Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  businessName: 'Textile Ledger',
  currency: 'LKR',
  limitBasis: 'outstanding',
  warningThreshold: 80,
}

type C = [name: string, contact: string, limit: number, grace: number, city: string]
const CUSTOMERS: C[] = [
  ['Silk Route Garments', 'Ayesha Perera', 500_000, 30, 'Colombo'],
  ['Royal Weave Boutique', 'Imran Khan', 180_000, 45, 'Kandy'],
  ['Cotton Craft Ltd', 'Dilshan Silva', 1_000_000, 60, 'Negombo'],
  ['Blue Loom Fashions', 'Fathima Rizvi', 100_000, 14, 'Galle'],
  ['Prime Tailors', 'Nimal Fernando', 300_000, 30, 'Kurunegala'],
  ['Urban Threads', 'Sara Jayasuriya', 400_000, 30, 'Colombo'],
  ['Heritage Sarees', 'Lakshmi Raj', 140_000, 21, 'Jaffna'],
  ['Kids Corner Apparel', 'Ruwan Bandara', 120_000, 30, 'Matara'],
  ['Elite Uniforms', 'Hassan Ali', 400_000, 45, 'Batticaloa'],
  ['Denim Depot', 'Kevin de Mel', 350_000, 30, 'Moratuwa'],
]

const FABRICS: [string, string, number][] = [
  ['Cotton poplin', 'm', 650],
  ['Silk satin', 'm', 2400],
  ['Linen blend', 'm', 1450],
  ['Denim 12oz', 'm', 1100],
  ['Polyester chiffon', 'm', 480],
  ['Batik print cotton', 'm', 900],
  ['Uniform twill', 'm', 820],
  ['Saree (handloom)', 'pcs', 8500],
]

// [customerIndex, daysAgo, [fabricIndex, qty][]]
const ORDERS: [number, number, [number, number][]][] = [
  // 0 Silk Route — exceeds limit
  [0, 95, [[1, 80], [0, 150]]],
  [0, 50, [[1, 100]]],
  [0, 20, [[2, 120], [5, 60]]],
  [0, 5, [[1, 40]]],
  // 1 Royal Weave — near limit, partially paid
  [1, 60, [[7, 12]]],
  [1, 25, [[1, 45]]],
  // 2 Cotton Craft — big buyer, healthy
  [2, 120, [[0, 600]]],
  [2, 70, [[0, 400], [6, 200]]],
  [2, 15, [[0, 300]]],
  // 3 Blue Loom — short grace, overdue
  [3, 40, [[4, 120]]],
  [3, 22, [[5, 70]]],
  // 4 Prime Tailors — fully paid
  [4, 80, [[6, 150]]],
  [4, 35, [[6, 100]]],
  // 5 Urban Threads — in grace
  [5, 10, [[3, 150]]],
  [5, 3, [[4, 200]]],
  // 6 Heritage Sarees — over limit and overdue
  [6, 75, [[7, 14]]],
  [6, 30, [[7, 10]]],
  // 7 Kids Corner — advance credit
  [7, 45, [[5, 50]]],
  // 8 Elite Uniforms — large, near limit
  [8, 100, [[6, 300]]],
  [8, 55, [[6, 350]]],
  [8, 12, [[6, 250]]],
  // 9 Denim Depot — moderate, one overdue
  [9, 65, [[3, 120]]],
  [9, 18, [[3, 90]]],
]

// [customerIndex, daysAgo, amount, method]
const PAYMENTS: [number, number, number, PaymentMethod][] = [
  [0, 60, 150_000, 'Bank transfer'],
  [0, 25, 80_000, 'Cheque'],
  [1, 30, 60_000, 'Cash'],
  [2, 90, 390_000, 'Bank transfer'],
  [2, 40, 300_000, 'Bank transfer'],
  [2, 10, 164_000, 'Cheque'],
  [3, 20, 25_000, 'Cash'],
  [4, 50, 123_000, 'Bank transfer'],
  [4, 5, 82_000, 'Card'],
  [6, 40, 60_000, 'Cash'],
  [7, 30, 60_000, 'Bank transfer'],
  [8, 70, 246_000, 'Bank transfer'],
  [8, 30, 150_000, 'Cheque'],
  [9, 40, 80_000, 'Cash'],
]

export function buildSeed(): Data {
  const t = today()
  const customers: Customer[] = CUSTOMERS.map(([name, contact, limit, grace, city], i) => ({
    id: uid(),
    name,
    contactPerson: contact,
    phone: `+94 7${(i % 8) + 1} ${String(1000000 + i * 734521).slice(0, 3)} ${String(4000 + i * 37)}`,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.$/, '')}@example.com`,
    address: `${10 + i * 7} Main Street, ${city}`,
    creditLimit: limit,
    gracePeriodDays: grace,
    notes: '',
    createdAt: addDays(t, -150),
  }))

  let seq = 1000
  const orders: Order[] = ORDERS.map(([ci, ago, items]) => {
    const date = addDays(t, -ago)
    return {
      id: uid(),
      orderNo: `ORD-${++seq}`,
      customerId: customers[ci].id,
      date,
      dueDate: addDays(date, customers[ci].gracePeriodDays),
      items: items.map(([fi, qty]) => ({ id: uid(), product: FABRICS[fi][0], unit: FABRICS[fi][1], rate: FABRICS[fi][2], quantity: qty })),
      notes: '',
    }
  })

  const payments: Payment[] = []
  for (const [ci, ago, amount, method] of [...PAYMENTS].sort((a, b) => b[1] - a[1])) {
    const cid = customers[ci].id
    const date = addDays(t, -ago)
    const custPays = payments.filter((p) => p.customerId === cid)
    const open = orders.filter((o) => o.customerId === cid && o.date <= date).map((o) => orderView(o, custPays, date))
    payments.push({
      id: uid(),
      customerId: cid,
      date,
      amount,
      method,
      reference: method === 'Cheque' ? `CHQ-${200000 + payments.length * 17}` : method === 'Bank transfer' ? `TRX${70000 + payments.length * 31}` : '',
      notes: '',
      allocations: autoAllocate(amount, open),
    })
  }

  return { customers, orders, payments, settings: { ...DEFAULT_SETTINGS } }
}
