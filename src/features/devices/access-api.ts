import type { DataTableState } from '@/components/data-table'
import { apiClient } from '@/lib/api-client'
import { toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'

export type AccessScan = {
  id: string
  tokenId: string | null
  deviceId: string
  deviceName: string | null
  organizationId: string | null
  organizationName: string | null
  userId: string | null
  userName: string | null
  allowed: boolean
  reason: string
  createdAt: string
}

export type AccessToken = {
  id: string
  token: string
  isDynamic: boolean
  qrValiditySeconds: number
  organizationId: string
  organizationName?: string | null
  locationScope: 'ALL' | 'SPECIFIC'
  locationIds: string[]
  locationNames?: string[]
  purpose: 'ACCESS' | 'CHECK_IN'
  label: string | null
  userId: string | null
  maxUses: number | null
  usedCount: number
  isActive: boolean
  expiresAt: string | null
  schedule: AccessScheduleSlot[] | null
  createdAt: string
}

export type AccessScheduleSlot = { dayOfWeek: number; startTime: string; endTime: string }

export type CreatedAccessToken = AccessToken & { token: string }

export type MyAccessToken = Omit<Pick<AccessToken, 'id' | 'token' | 'isDynamic' | 'qrValiditySeconds' | 'label' | 'purpose' | 'organizationId' | 'organizationName' | 'locationScope' | 'locationIds' | 'locationNames' | 'expiresAt'>, 'token'> & { token: string | null }

export function getMyAccessTokensRequest(customerId: string) {
  return apiClient.get<MyAccessToken[]>('/access/my-tokens', { headers: { 'x-org-id': customerId } })
}

export type DynamicAccessQr = { value: string; expiresAt: string; refreshAfterMs: number }

export function getMyDynamicAccessQrRequest(id: string, customerId: string) {
  return apiClient.get<DynamicAccessQr>(`/access/my-tokens/${id}/qr`, { headers: { 'x-org-id': customerId } })
}

export function getManagedDynamicAccessQrRequest(id: string, customerId?: string) {
  return apiClient.get<DynamicAccessQr>(`/access/tokens/${id}/qr`, customerId ? { headers: { 'x-org-id': customerId } } : undefined)
}

export async function getAccessScansRequest(state: DataTableState<AccessScan>, filters?: Record<string, unknown>) {
  const result = await apiClient.post<ApiListResult<AccessScan>>('/access/scans/list', toApiListDto(state, filters))
  return toDataTableResult(result)
}

export function getAccessScanCodeRequest(id: string) {
  return apiClient.get<{ code: string }>(`/access/scans/${id}/code`)
}

export async function getAccessTokensRequest(state: DataTableState<AccessToken>, filters?: Record<string, unknown>) {
  const result = await apiClient.post<ApiListResult<AccessToken>>('/access/tokens/list', toApiListDto(state, filters))
  return toDataTableResult(result)
}

export function createAccessTokenRequest(input: {
  userId: string
  organizationId: string
  locationScope: 'ALL' | 'SPECIFIC'
  locationIds: string[]
  purpose: 'ACCESS' | 'CHECK_IN'
  isDynamic?: boolean
  qrValiditySeconds?: number
  token?: string
  label?: string
  maxUses?: number
  expiresAt?: string
  schedule?: AccessScheduleSlot[] | null
}, customerId: string) {
  return apiClient.post<CreatedAccessToken>('/access/tokens', input, { headers: { 'x-org-id': customerId } })
}

export function updateAccessTokenRequest(id: string, input: {
  token?: string
  isDynamic?: boolean
  qrValiditySeconds?: number
  label?: string | null
  maxUses?: number | null
  expiresAt?: string | null
  schedule?: AccessScheduleSlot[] | null
  locationScope?: 'ALL' | 'SPECIFIC'
  locationIds?: string[]
}, customerId?: string) {
  return apiClient.patch<AccessToken>(`/access/tokens/${id}`, input,
    customerId ? { headers: { 'x-org-id': customerId } } : undefined)
}

export function deactivateAccessTokenRequest(id: string, customerId?: string) {
  return apiClient.patch<{ id: string; isActive: boolean }>(`/access/tokens/${id}/deactivate`, {},
    customerId ? { headers: { 'x-org-id': customerId } } : undefined)
}

export function activateAccessTokenRequest(id: string, customerId?: string) {
  return apiClient.patch<{ id: string; isActive: boolean }>(`/access/tokens/${id}/activate`, {},
    customerId ? { headers: { 'x-org-id': customerId } } : undefined)
}
