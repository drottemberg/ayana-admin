export type OrderStatus = 'DRAFT' | 'RECEIVED' | 'PREPARING' | 'READY' | 'PICKED_UP' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'ERROR' | 'PREORDER'
export type OrderPaymentStatus = 'QUOTE' | 'PENDING' | 'PROCESSING' | 'PAID' | 'REFUNDED' | 'CANCELLED' | 'FAILED' | 'PROCESSING_REFUND' | 'OFFERED'
export type OrderType = 'MEMBERSHIP' | 'PRODUCT' | 'MIXED'

export type Order = {
  id: string
  organizationId: string
  userId?: string | null
  guestName?: string | null
  type: OrderType
  source: string
  status: OrderStatus
  paymentStatus: OrderPaymentStatus
  paymentMethod?: string | null
  deliveryType: string
  currency: string
  total: number
  totalExclVat: number
  totalVat: number
  manualDiscountPercent?: number | null
  manualDiscountAmount?: number
  note?: string | null
  tableNumber?: string | null
  shortCode?: string | null
  pickupNumber?: number | null
  clientContractId?: string | null
  createdAt: string
  updatedAt: string
  customer: { id: string; name: string }
  location: { id: string; name: string; timezone?: string | null }
  user: { id: string; firstName?: string | null; lastName?: string | null; email?: string | null } | null
  partnershipDiscountSources?: string | null
  partnershipDiscountAmount?: number | null
}

export type OrderItem = {
  id: string
  productName: string
  variantName?: string | null
  variantLabel?: string | null
  quantity: number
  unitPrice: number
  originalUnitPrice?: number | null
  discountPercent?: number | null
  partnershipId?: string | null
  partnershipName?: string | null
  unitPriceExcl: number
  vatRate: number
  subtotal: number
  vatAmount: number
  manualDiscountAmount?: number
  notes?: string | null
}

export type OrderItemModifier = {
  id: string
  name: string
  price: number
  quantity: number
}

export type OrderStatusHistoryEntry = {
  status: OrderStatus
  comment?: string | null
  createdAt: string
}

export type FinancialTransaction = {
  id: string
  type: string
  status: string
  amount: number
  currency: string
  source: string
  externalId?: string | null
  reason?: string | null
  createdAt: string
}

export type OrderManagementDetails = {
  order: Order
  gift?: {
    kind: 'PURCHASE' | 'TRANSFER'
    status: string
    recipientName: string
    recipientEmail: string
    message?: string | null
    scheduledAt?: string | null
    deliveredAt?: string | null
  } | null
  items: OrderItem[]
  modifiers: Record<string, OrderItemModifier[]>
  history: OrderStatusHistoryEntry[]
  transactions: FinancialTransaction[]
}
