export type ISODate = string // YYYY-MM-DD

export interface Customer {
  id: string
  name: string
  contactPerson: string
  phone: string
  email: string
  address: string
  /** Maximum amount the customer may owe / purchase (depends on Settings.limitBasis). */
  creditLimit: number
  /** Days after an order date before payment becomes overdue. */
  gracePeriodDays: number
  notes: string
  createdAt: ISODate
  /** Email of the team member who manages this customer ('' = unassigned). Cloud mode only. */
  managedBy?: string
}

export interface OrderItem {
  id: string
  product: string
  quantity: number
  unit: string
  rate: number
}

export interface Order {
  id: string
  orderNo: string
  customerId: string
  date: ISODate
  /** Defaults to date + customer's grace period; editable per order. */
  dueDate: ISODate
  items: OrderItem[]
  notes: string
}

export type PaymentMethod = 'Cash' | 'Bank transfer' | 'Cheque' | 'Card' | 'Other'
export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Bank transfer', 'Cheque', 'Card', 'Other']

export interface Allocation {
  orderId: string
  amount: number
}

export interface Payment {
  id: string
  customerId: string
  date: ISODate
  amount: number
  method: PaymentMethod
  reference: string
  notes: string
  /** How this payment is broken down across the customer's orders. Remainder is an advance/credit. */
  allocations: Allocation[]
}

export type LimitBasis = 'outstanding' | 'purchases'

export interface Settings {
  businessName: string
  currency: string
  /** outstanding = unpaid balance is compared to the limit; purchases = total purchases are compared. */
  limitBasis: LimitBasis
  /** Usage % at which a customer is flagged amber ("near limit"). */
  warningThreshold: number
}

export interface Data {
  customers: Customer[]
  orders: Order[]
  payments: Payment[]
  settings: Settings
}
