import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'
import { apiClient } from '@/lib/api-client'
import type { Order, OrderManagementDetails, OrderStatus } from '@/types/order'
import { getLocationFilterOptionsRequest } from '@/features/locations/api'

export const ordersListConfig = {
  url: '/orders/list',
  toPayload: (state: DataTableState<Order>, filters?: Record<string, unknown>) => toApiListDto(state, filters),
  toResult: (result: ApiListResult<unknown>): DataTableAsyncResult<Order> => toDataTableResult(result as ApiListResult<Order>),
}

export async function getOrdersRequest(state: DataTableState<Order>, filters?: Record<string, unknown>): Promise<DataTableAsyncResult<Order>> {
  const result = await apiClient.post<ApiListResult<Order>>(ordersListConfig.url, ordersListConfig.toPayload(state, filters))
  return toDataTableResult(result)
}

export function setOrderStatusRequest(orderId: string, status: OrderStatus, comment?: string) {
  return apiClient.patch<Order>(`/orders/${orderId}/status`, { status, comment })
}

export function sendOrderInvoiceRequest(orderId: string, email: string, name: string) {
  return apiClient.post<{ email: string; shortCode: string }>(`/orders/manage/${orderId}/invoice`, { email, name })
}

export type KitchenLocation = {
  id: string
  name: string
  parentId: string
  currency?: string | null
  timezone?: string | null
  storefrontUrl?: string | null
}

export type KitchenOrder = {
  id: string
  type: 'PRODUCT' | 'MEMBERSHIP' | 'MIXED'
  status: OrderStatus
  shortCode?: string | null
  pickupNumber?: number | null
  deliveryType: string
  currency: string
  createdAt: string
  note?: string | null
  tableNumber?: string | null
  customerFirstName?: string | null
  customerLastName?: string | null
  guestName?: string | null
  canSendPickupReminder?: boolean
  total?: number | null
  paymentStatus?: string | null
  paymentMethod?: string | null
  userId?: string | null
  lastReminderAt?: string | null
  lastVoiceReminderAt?: string | null
  issues?: Array<{ id: string; category: string; status: string; description: string; resolution?: string | null; resolutionNote?: string | null }>
  items: Array<{
    id: string
    productName: string
    variantName?: string | null
    variantLabel?: string | null
    quantity: number
    notes?: string | null
    modifiers: Array<{ id: string; name: string; quantity: number; price: number }>
  }>
}

export type KitchenOrderDetail = {
  order: {
    id: string
    type: 'PRODUCT' | 'MEMBERSHIP' | 'MIXED'
    status: OrderStatus
    paymentStatus: string
    paymentMethod?: string | null
    deliveryType: string
    currency: string
    total: number
    totalExclVat: number
    totalVat: number
    manualDiscountPercent?: number | null
    shortCode?: string | null
    pickupNumber?: number | null
    createdAt: string
    updatedAt: string
    note?: string | null
    tableNumber?: string | null
    guestName?: string | null
    customer: { id: string; firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null } | null
    location: { id: string; name: string }
  }
  items: Array<{
    id: string
    variantId: string
    productName: string
    variantName?: string | null
    variantLabel?: string | null
    quantity: number
    unitPrice: number
    unitPriceExcl: number
    vatRate: number
    subtotal: number
    vatAmount: number
    manualDiscountAmount?: number
    notes?: string | null
    modifiers: Array<{ id: string; modifierId: string; name: string; price: number; quantity: number }>
  }>
  history: Array<{ status: string; comment?: string | null; createdAt: string }>
  transactions: Array<{ id: string; type: string; status: string; amount: number; currency: string; source: string; reason?: string | null; createdAt: string }>
  issues: Array<{
    id: string
    itemId?: string | null
    category: string
    status: string
    description: string
    proposedReplacement?: string | null
    proposedReplacementVariantId?: string | null
    replacementOptions?: Array<{ id: string; label: string; variantLabel?: string | null; price: number; stock: number }>
    resolution?: string | null
    resolutionNote?: string | null
    resolutionAmount?: number | null
    createdAt: string
    resolvedAt?: string | null
  }>
}

export type KitchenCatalog = {
  currency: string
  products: Array<{
    id: string
    name: string
    category: string
    variants: Array<{ id: string; label: string; price: number; originalPrice?: number; stock: number; available: boolean }>
    modifierGroups: Array<{ id: string; name: string; required: boolean; minSelect: number; maxSelect: number; options: Array<{ id: string; name: string; price: number }> }>
  }>
}

export type KitchenCartInput = {
  locationId: string
  expectedUpdatedAt: string
  guestName: string
  manualDiscountPercent: number | null
  items: Array<{ sourceItemId?: string; variantId: string; quantity: number; modifierIds: string[]; notes?: string }>
}

export function getKitchenCatalogRequest(locationId: string) {
  return apiClient.get<KitchenCatalog>('/orders/kitchen/catalog', { params: { locationId } })
}

export function replaceKitchenCartRequest(orderId: string, input: KitchenCartInput) {
  return apiClient.patch<KitchenOrderDetail>(`/orders/kitchen/${orderId}/cart`, input)
}

export type KitchenIssueCategory = 'MISSING_INGREDIENT' | 'OUT_OF_STOCK' | 'DELAY' | 'WRONG_ITEM' | 'QUALITY' | 'OTHER'
export type KitchenIssueResolution = 'ASK_CUSTOMER' | 'REMOVE_ITEM_REFUND' | 'CANCEL_ORDER_REFUND' | 'CONTINUE_REMAINDER' | 'OTHER'

export type KitchenOrdersResult = {
  acceptsProductOrders: boolean
  activeOrders: KitchenOrder[]
  awaitingPaymentOrders: KitchenOrder[]
  recentOrders: KitchenOrder[]
}

export function getKitchenLocationsRequest(customerId?: string) {
  return apiClient.get<KitchenLocation[]>('/orders/kitchen/locations', {
    params: customerId ? { customerId } : undefined,
  })
}

export function getKitchenOrdersRequest(locationId: string) {
  return apiClient.get<KitchenOrdersResult>('/orders/kitchen', { params: { locationId } })
}

export function setKitchenProductOrderAvailabilityRequest(locationId: string, acceptsProductOrders: boolean) {
  return apiClient.patch<{ locationId: string; acceptsProductOrders: boolean }>(
    '/orders/kitchen/product-order-availability', { locationId, acceptsProductOrders },
  )
}

export function refreshKitchenLightsRequest(locationId: string) {
  return apiClient.post<{ pendingOrders: number; lightsActive: boolean }>(
    '/orders/kitchen/lights/reset', { locationId },
  )
}

export function setKitchenOrderStatusRequest(orderId: string, locationId: string, status: OrderStatus, comment?: string) {
  return apiClient.patch<KitchenOrder>(`/orders/kitchen/${orderId}/status`, { locationId, status, comment })
}

export function startTerminalPaymentRequest(orderId: string) {
  return apiClient.post<{ orderId: string; readerLabel: string; status: string }>(`/orders/${orderId}/terminal-payment/start`, {})
}

export function cancelKitchenTerminalPaymentRequest(orderId: string, locationId: string) {
  return apiClient.post<{ success: boolean; orderId: string; paymentStatus: string }>(
    `/orders/kitchen/${orderId}/terminal-payment/cancel`, { locationId },
  )
}

export function cancelAwaitingKitchenOrderRequest(orderId: string, locationId: string) {
  return apiClient.post<{ success: boolean; orderId: string; status: string; paymentStatus: string }>(
    `/orders/kitchen/${orderId}/cancel-order`, { locationId },
  )
}

export function getKitchenOrderDetailsRequest(orderId: string, locationId: string) {
  return apiClient.get<KitchenOrderDetail>(`/orders/kitchen/${orderId}`, { params: { locationId } })
}

export function sendKitchenPickupReminderRequest(orderId: string, locationId: string) {
  return apiClient.post<{ success: boolean; shortCode: string; sentAt: string }>(`/orders/kitchen/${orderId}/reminder`, { locationId })
}

export function sendKitchenVoiceReminderRequest(orderId: string, locationId: string) {
  return apiClient.post<{ success: boolean; shortCode: string; requestedAt: string }>(`/orders/kitchen/${orderId}/voice-reminder`, { locationId })
}

export function reportKitchenOrderIssueRequest(orderId: string, locationId: string, input: { category: KitchenIssueCategory; itemId?: string; description: string }) {
  return apiClient.post<KitchenOrderDetail['issues'][number]>(`/orders/kitchen/${orderId}/issues`, input, { params: { locationId } })
}

export function resolveKitchenOrderIssueRequest(orderId: string, issueId: string, locationId: string, input: { resolution: KitchenIssueResolution; proposedReplacement?: string; replacementVariantId?: string; resolutionNote?: string; refundAmount?: number }) {
  return apiClient.patch<KitchenOrderDetail['issues'][number]>(`/orders/kitchen/${orderId}/issues/${issueId}`, input, { params: { locationId } })
}

export type CancelOrderInput = {
  refundMode: 'NONE' | 'PARTIAL' | 'FULL'
  refundAmount?: number
  reason?: string
  requestKey: string
}

export function cancelOrderRequest(orderId: string, input: CancelOrderInput) {
  return apiClient.post<Order>(`/orders/${orderId}/cancel`, input)
}

export type RefundOrderInput = {
  refundMode: 'PARTIAL' | 'FULL'
  refundAmount?: number
  reason?: string
  requestKey: string
}

export function refundOrderRequest(orderId: string, input: RefundOrderInput) {
  return apiClient.post<{ success: boolean; orderId: string; refundAmount: number; refundStatus: string; paymentStatus: string; currency: string }>(
    `/orders/${orderId}/refund`, input,
  )
}

export function getOrderManagementDetailsRequest(orderId: string) {
  return apiClient.get<OrderManagementDetails>(`/orders/manage/${orderId}`)
}

export async function getOrderLocationOptions(search: string, page = 1) {
  return getLocationFilterOptionsRequest(search, page)
}
