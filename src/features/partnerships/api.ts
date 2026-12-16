import { apiClient } from '@/lib/api-client'

export type PartnershipDiscount = { productId?: string | null; pricingOptionId?: string | null; percent: number | null; amount: number | null; productName?: string | null; pricingOptionName?: string | null }
export type Partnership = Record<string, unknown> & {
  id: string
  customerId: string
  customerName?: string | null
  name: string
  locationScope: 'ALL' | 'SPECIFIC'
  audienceScope: 'ALL' | 'SPECIFIC'
  endsAt?: string | null
  locationIds: string[]
  locations: Array<{ id: string; name: string }>
  emailRules: string[]
  productDiscounts: PartnershipDiscount[]
  pricingOptionDiscounts: PartnershipDiscount[]
  isActive: boolean
  isDeleted: boolean
  status: 'ACTIVE' | 'DISABLED' | 'EXPIRED' | 'DELETED'
  deletedAt?: string | null
}
export type PartnershipInput = {
  name: string
  locationScope: 'ALL' | 'SPECIFIC'
  audienceScope: 'ALL' | 'SPECIFIC'
  endsAt: string | null
  isActive: boolean
  locationIds: string[]
  emailRules: string[]
  productDiscounts: Array<{ productId: string | null; percent: number | null; amount: number | null }>
  pricingOptionDiscounts: Array<{ pricingOptionId: string | null; percent: number | null; amount: number | null }>
}

function withCustomer(path: string, customerId: string) {
  return `${path}?${new URLSearchParams({ customerId })}`
}

export function listPartnershipsRequest(customerId?: string, search = '', status?: 'ACTIVE' | 'DISABLED' | 'EXPIRED' | 'DELETED' | 'ALL') {
  const params = new URLSearchParams()
  if (customerId) params.set('customerId', customerId)
  if (search.trim()) params.set('search', search.trim())
  if (status) params.set('status', status)
  return apiClient.get<Partnership[]>(`/partnerships?${params}`)
}

export function createPartnershipRequest(customerId: string, input: PartnershipInput) {
  return apiClient.post<Partnership>(withCustomer('/partnerships', customerId), input)
}

export function updatePartnershipRequest(customerId: string, partnershipId: string, input: PartnershipInput) {
  return apiClient.patch<Partnership>(withCustomer(`/partnerships/${partnershipId}`, customerId), input)
}

export function setPartnershipStatusRequest(customerId: string, partnershipId: string, isActive: boolean) {
  return apiClient.patch(withCustomer(`/partnerships/${partnershipId}/status`, customerId), { isActive })
}

export function deletePartnershipRequest(customerId: string, partnershipId: string) {
  return apiClient.delete(withCustomer(`/partnerships/${partnershipId}`, customerId))
}
