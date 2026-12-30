import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { apiClient } from '@/lib/api-client'

export type CustomerMessagingConfig = {
  webChatApiKey?: string | null
  webChatAllowedDomains?: string[]
  whatsappPhoneNumberId?: string | null
  whatsappBusinessPhoneNumber?: string | null
  whatsappBusinessAccountId?: string | null
  telegramBotUsername?: string | null
  hasWhatsappAccessToken?: boolean
  hasWhatsappVerifyToken?: boolean
  hasTelegramBotToken?: boolean
  hasTelegramWebhookSecret?: boolean
  updatedAt?: string | null
}

export type CustomerPromptProfile = {
  agentName?: string | null
  mood?: string | null
  communicationStyle?: string | null
  philosophy?: string | null
  welcomeMessage?: string | null
  objectives?: string | null
  highlights?: string | null
  doNotSay?: string | null
  extraInstructions?: string | null
  updatedAt?: string | null
}

export type CustomerMessagingConfigRow = CustomerMessagingConfig & {
  id: string
  whatsapp: string
  telegram: string
  webChat: string
}

export type CustomerPromptProfileRow = CustomerPromptProfile & {
  id: string
  summary: string
}

export type ClientAppLinks = {
  bookingAppUrlTemplate: string | null
  orderAppUrlTemplate: string | null
  appleStoreUrl?: string | null
  googlePlayUrl?: string | null
}

export type ClientAppLinksRow = ClientAppLinks & { id: string; name: string }

export type CustomerLocationPolicyRow = {
  id: string
  name: string
  policy: Record<string, unknown> | null
  lateCancelWindowHours: number
  lateCancelPenaltyCredits: number
  noShowPenaltyCredits: number
  openingDate: string | null
  isConfigured: boolean
}

export type CustomerSettingKind = 'messaging-config' | 'prompt-profile' | 'location-policy' | 'app-links'

const customerSettingPath = (customerId: string) => `/customers/${encodeURIComponent(customerId)}`

export const customerSettingsQueryKeys = {
  all: ['customer-settings'] as const,
  customer: (customerId: string) => [...customerSettingsQueryKeys.all, customerId] as const,
}

export type CustomerEmailSettings = {
  emailFromName: string | null
  replyEmail: string | null
  defaultName: string
  defaultReplyEmail: string | null
}

export function getCustomerEmailSettingsRequest(customerId: string) {
  return apiClient.get<CustomerEmailSettings>(`${customerSettingPath(customerId)}/email-settings`)
}

export function updateCustomerEmailSettingsRequest(
  customerId: string,
  input: Pick<CustomerEmailSettings, 'emailFromName' | 'replyEmail'>,
) {
  return apiClient.patch<Pick<CustomerEmailSettings, 'emailFromName' | 'replyEmail'>>(
    `${customerSettingPath(customerId)}/email-settings`, input,
  )
}

export async function getCustomerMessagingConfigRequest(customerId: string) {
  return apiClient.get<CustomerMessagingConfig | null>(`${customerSettingPath(customerId)}/messaging-config`)
}

export async function updateCustomerMessagingConfigRequest(customerId: string, payload: Record<string, unknown>) {
  return apiClient.patch(`${customerSettingPath(customerId)}/messaging-config`, payload)
}

export async function getCustomerPromptProfileRequest(customerId: string) {
  return apiClient.get<CustomerPromptProfile | null>(`${customerSettingPath(customerId)}/prompt-profile`)
}

export async function updateCustomerPromptProfileRequest(customerId: string, payload: Record<string, unknown>) {
  return apiClient.patch(`${customerSettingPath(customerId)}/prompt-profile`, payload)
}

export async function getCustomerLocationPoliciesRequest(customerId: string) {
  return apiClient.get<CustomerLocationPolicyRow[]>(`${customerSettingPath(customerId)}/location-policies`)
}

export async function updateCustomerLocationPolicyRequest(
  customerId: string,
  locationId: string,
  payload: Record<string, unknown>,
) {
  return apiClient.patch(
    `${customerSettingPath(customerId)}/locations/${encodeURIComponent(locationId)}/policy`,
    payload,
  )
}

export async function getCustomerClientAppLinksRequest(customerId: string) {
  return apiClient.get<{ customer: ClientAppLinks; locations?: ClientAppLinksRow[] }>(`${customerSettingPath(customerId)}/app-links`)
}

export async function getLocationClientAppLinksRequest(customerId: string, locationId: string) {
  return apiClient.get<ClientAppLinksRow>(`${customerSettingPath(customerId)}/locations/${encodeURIComponent(locationId)}/app-links`)
}

export async function updateCustomerClientAppLinksRequest(customerId: string, payload: ClientAppLinks) {
  return apiClient.patch(`${customerSettingPath(customerId)}/app-links`, payload)
}

export async function updateLocationClientAppLinksRequest(customerId: string, locationId: string, payload: ClientAppLinks) {
  return apiClient.patch(`${customerSettingPath(customerId)}/locations/${encodeURIComponent(locationId)}/app-links`, payload)
}

export async function loadCustomerClientAppLinksRow(customerId: string, _state: DataTableState<ClientAppLinksRow>): Promise<DataTableAsyncResult<ClientAppLinksRow>> {
  const result = await getCustomerClientAppLinksRequest(customerId)
  const row = { ...result.customer, id: customerId, name: 'Customer defaults' }
  return { items: [row], count: 1, pageCount: 1 }
}

export async function loadLocationClientAppLinksRow(customerId: string, locationId: string, _state: DataTableState<ClientAppLinksRow>): Promise<DataTableAsyncResult<ClientAppLinksRow>> {
  const item = await getLocationClientAppLinksRequest(customerId, locationId)
  return { items: [{ ...item, name: item.name || 'Location' }], count: 1, pageCount: 1 }
}

export async function loadCustomerMessagingConfigRow(
  customerId: string,
  _state: DataTableState<CustomerMessagingConfigRow>,
): Promise<DataTableAsyncResult<CustomerMessagingConfigRow>> {
  const config = await getCustomerMessagingConfigRequest(customerId)
  const row: CustomerMessagingConfigRow = {
    ...config,
    id: customerId,
    webChat: config?.webChatApiKey
      ? config.webChatAllowedDomains?.join(', ') || 'Key configured'
      : 'Not configured',
    whatsapp: config?.whatsappPhoneNumberId || config?.whatsappBusinessPhoneNumber || config?.hasWhatsappAccessToken ? 'Configured' : 'Not configured',
    telegram: config?.telegramBotUsername
      ? `@${config.telegramBotUsername}`
      : config?.hasTelegramBotToken
        ? 'Token configured'
        : 'Not configured',
  }
  return { items: [row], count: 1, pageCount: 1 }
}

export async function loadCustomerPromptProfileRow(
  customerId: string,
  _state: DataTableState<CustomerPromptProfileRow>,
): Promise<DataTableAsyncResult<CustomerPromptProfileRow>> {
  const profile = await getCustomerPromptProfileRequest(customerId)
  const summary = profile
    ? Object.values(profile).find((value) => typeof value === 'string' && value.trim())
    : undefined
  const row: CustomerPromptProfileRow = {
    ...profile,
    id: customerId,
    summary: typeof summary === 'string' ? summary : 'Not configured',
  }
  return { items: [row], count: 1, pageCount: 1 }
}

export async function loadCustomerLocationPolicies(
  customerId: string,
  _state: DataTableState<CustomerLocationPolicyRow>,
): Promise<DataTableAsyncResult<CustomerLocationPolicyRow>> {
  const locations = await getCustomerLocationPoliciesRequest(customerId)
  const items = locations.map(toCustomerLocationPolicyRow)
  return { items, count: items.length, pageCount: 1 }
}

export async function loadCustomerLocationPolicy(
  customerId: string,
  locationId: string,
  _state: DataTableState<CustomerLocationPolicyRow>,
): Promise<DataTableAsyncResult<CustomerLocationPolicyRow>> {
  const locations = await getCustomerLocationPoliciesRequest(customerId)
  const location = locations.find((item) => item.id === locationId)
  const items = location ? [toCustomerLocationPolicyRow(location)] : []
  return { items, count: items.length, pageCount: 1 }
}

function toCustomerLocationPolicyRow(item: CustomerLocationPolicyRow): CustomerLocationPolicyRow {
  const policy = item.policy
  return {
    ...item,
    lateCancelWindowHours: Number(policy?.lateCancelWindowHours ?? 12),
    lateCancelPenaltyCredits: Number(policy?.lateCancelPenaltyCredits ?? 1),
    noShowPenaltyCredits: Number(policy?.noShowPenaltyCredits ?? 1),
    openingDate: typeof policy?.openingDate === 'string' ? policy.openingDate : null,
    isConfigured: Boolean(policy),
  }
}
