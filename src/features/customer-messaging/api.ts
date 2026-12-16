import { apiClient } from '@/lib/api-client'
import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'

export type BroadcastActivity = 'ALL' | 'CLASS_BOOKING' | 'CLASS_PURCHASE' | 'CLASS_BOOKING_OR_PURCHASE' | 'PRODUCT_PURCHASE' | 'BOTH'

export type BroadcastAudienceFilters = {
  locationIds: string[]
  activity: BroadcastActivity
  attendedSessions?: string[]
  remainingSessions?: string[]
  contractId?: string[]
  contractLocationId?: string[]
  purchaseLocationId?: string[]
  status?: string[]
  purchasedProductId?: string[]
}

export type BroadcastChannel = 'WHATSAPP' | 'TELEGRAM' | 'EMAIL'
export type BroadcastReplyButton = { label: string }

export type ApprovedWhatsappTemplate = {
  name: string
  language: string
  category: string
  bodyText: string
  bodyParameterCount: number
  bodyParameterNames: string[]
  bodyParameterFormat: 'NAMED' | 'POSITIONAL' | 'NONE'
  headerImage: boolean
}

export type WhatsappLibraryTemplate = {
  name: string
  language: string
  category: string
  topic: string | null
  usecase: string | null
  industry: string[]
  header: string | null
  body: string
  buttons: Array<{ type: string; text?: string; [key: string]: unknown }>
  bodyParameterCount: number
  bodyParameterNames: string[]
  bodyParameterFormat: 'NAMED' | 'POSITIONAL' | 'NONE'
}

export type CreateWhatsappTemplateFromLibraryResult = {
  id: string | null
  name: string
  language: string
  category: string
  status: string
}

export type BroadcastRecipient = {
  id: string
  userId: string
  userName: string
  email: string | null
  emailInvalid: boolean
  phone: string | null
  channel: 'WHATSAPP' | 'TELEGRAM' | 'EMAIL'
  channelId: string
  channelLabel: string
  lastContactAt: string | null
  whatsappWindowOpen: boolean | null
}

export type BroadcastAudience = {
  items: BroadcastRecipient[]
  total: number
  people: number
}

export type BroadcastSendResult = {
  campaignId: string
  inProgress: boolean
  total: number
  channelsTotal: number
  channelsSent: number
  channelsAccepted: number
  emailsTotal: number
  emailsSent: number
  emailsAccepted: number
  warnings: Array<{
    recipientId: string
    userName: string
    channel: BroadcastRecipient['channel']
    warning: string
  }>
  suppressed: Array<{
    recipientId: string
    userName: string
    channel: BroadcastRecipient['channel'] | 'EMAIL'
  }>
  failed: Array<{
    recipientId: string
    userName: string
    channel: BroadcastRecipient['channel'] | 'EMAIL'
    sent: false
    error: string
  }>
}

export type BroadcastHistoryItem = Record<string, unknown> & {
  id: string
  name: string
  customerId: string
  customerName: string | null
  status: 'DRAFT' | 'SENDING' | 'SENT' | 'PARTIAL' | 'FAILED'
  message: string
  media: Array<{ name: string; mimeType: string; size: number; url: string }>
  createdAt: string
  total: number
  counts: Record<string, number>
  filters?: {
    locationIds: string[]
    activity: BroadcastActivity
    channels?: BroadcastChannel[]
    emailSubject?: string
    emailPreheader?: string
    whatsappTemplate?: { name: string; language: string; bodyParameters: string[]; bodyParameterNames?: string[]; headerImage: boolean } | null
    buttons?: BroadcastReplyButton[]
  } | null
}

export type BroadcastDelivery = Record<string, unknown> & {
    id: string
    userId: string
    userChannelId: string | null
    messageId: string | null
    message: { id: string; content: string; createdAt: string } | null
    userChannel: { id: string; channel: 'WHATSAPP' | 'TELEGRAM' | 'WEB'; channelId: string } | null
    recipientName: string
    destination: string
    channel: 'WHATSAPP' | 'TELEGRAM' | 'EMAIL'
    status: 'PENDING' | 'ACCEPTED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'SUPPRESSED'
    error: string | null
    sentAt: string | null
    deliveredAt: string | null
    readAt: string | null
    failedAt: string | null
    events: Array<{ status: string; providerMessageId: string | null; occurredAt: string; details: unknown }>
}

export type BroadcastHistoryDetail = BroadcastHistoryItem & {
  filters: {
    locationIds: string[]
    activity: BroadcastActivity
    channels?: BroadcastChannel[]
    emailSubject?: string
    emailPreheader?: string
    whatsappTemplate?: { name: string; language: string; bodyParameters: string[]; bodyParameterNames?: string[]; headerImage: boolean } | null
    buttons?: BroadcastReplyButton[]
  } | null
  deliveries: BroadcastDelivery[]
}

export async function getBroadcastCampaignsRequest(state: DataTableState<BroadcastHistoryItem>): Promise<DataTableAsyncResult<BroadcastHistoryItem>> {
  const result = await apiClient.post<ApiListResult<BroadcastHistoryItem>>(
    '/messaging/broadcast/campaigns/list',
    toApiListDto(state),
  )
  return toDataTableResult(result)
}

export async function getBroadcastCampaignDetailRequest(broadcastId: string): Promise<BroadcastHistoryDetail> {
  return apiClient.get<BroadcastHistoryDetail>(`/messaging/broadcast/campaigns/${broadcastId}`)
}

export async function retryBroadcastCampaignRequest(broadcastId: string): Promise<{ campaignId: string; retried: number; sent: number; failed: number; suppressed: number; skipped: number }> {
  return apiClient.post(`/messaging/broadcast/campaigns/${broadcastId}/retry`, {})
}

export async function getBroadcastCustomerOptions(search: string, page = 1) {
  const result = await apiClient.post<ApiListResult<{ id: string; name: string }>>('/customers/list', {
    filters: { contractId: null },
    search: search.trim() || undefined,
    page,
    limit: 20,
    orderBy: 'name',
    order: 'asc',
  })
  return { items: result.items.map((customer) => ({ id: customer.id, label: customer.name })), total: result.total }
}

export async function getCustomerBroadcastHistoryRequest(customerId: string): Promise<BroadcastHistoryItem[]> {
  return apiClient.get<BroadcastHistoryItem[]>(`/messaging/broadcast/customers/${customerId}/history`)
}

export type CustomerBroadcastDraft = {
  id: string
  customerId: string
  name: string
  message: string
  filters: Record<string, unknown>
  media: Array<{ name: string; mimeType: string; size: number }>
  updatedAt: string
}

export async function getCustomerBroadcastDraftRequest(customerId: string): Promise<CustomerBroadcastDraft | null> {
  return apiClient.get<CustomerBroadcastDraft | null>(`/messaging/broadcast/customers/${customerId}/draft`)
}

export async function getCustomerBroadcastDraftMediaRequest(customerId: string, draftId: string, index: number): Promise<Blob> {
  return apiClient.get<Blob>(`/messaging/broadcast/customers/${customerId}/draft/${draftId}/media/${index}`, { responseType: 'blob' })
}

export async function saveCustomerBroadcastDraftRequest(customerId: string, draft: Record<string, unknown>, files: File[]): Promise<CustomerBroadcastDraft> {
  const body = new FormData()
  body.append('draft', JSON.stringify(draft))
  files.forEach((file) => body.append('files', file, file.name))
  return apiClient.post<CustomerBroadcastDraft>(`/messaging/broadcast/customers/${customerId}/draft`, body)
}

export async function deleteCustomerBroadcastDraftRequest(customerId: string): Promise<{ deleted: boolean }> {
  return apiClient.delete<{ deleted: boolean }>(`/messaging/broadcast/customers/${customerId}/draft`)
}

export async function getCustomerBroadcastHistoryDetailRequest(customerId: string, broadcastId: string): Promise<BroadcastHistoryDetail> {
  return apiClient.get<BroadcastHistoryDetail>(`/messaging/broadcast/customers/${customerId}/history/${broadcastId}`)
}

export async function getCustomerBroadcastAudienceRequest(
  customerId: string,
  filters: BroadcastAudienceFilters,
): Promise<BroadcastAudience> {
  return apiClient.post<BroadcastAudience>(`/messaging/broadcast/customers/${customerId}/audience`, filters)
}

export async function getApprovedWhatsappTemplatesRequest(customerId: string): Promise<ApprovedWhatsappTemplate[]> {
  return apiClient.get<ApprovedWhatsappTemplate[]>(`/messaging/broadcast/customers/${customerId}/whatsapp-templates`)
}

export async function getWhatsappTemplateLibraryRequest(
  customerId: string,
  language: string,
  search: string,
): Promise<WhatsappLibraryTemplate[]> {
  const params = new URLSearchParams({ language })
  if (search.trim()) params.set('search', search.trim())
  return apiClient.get<WhatsappLibraryTemplate[]>(`/messaging/broadcast/customers/${customerId}/whatsapp-template-library?${params}`)
}

export async function createWhatsappTemplateFromLibraryRequest(input: {
  customerId: string
  name: string
  libraryTemplateName: string
  language: string
  buttonInputs: Array<Record<string, unknown>>
}): Promise<CreateWhatsappTemplateFromLibraryResult> {
  return apiClient.post<CreateWhatsappTemplateFromLibraryResult>(
    `/messaging/broadcast/customers/${input.customerId}/whatsapp-template-library`,
    {
      name: input.name,
      libraryTemplateName: input.libraryTemplateName,
      language: input.language,
      buttonInputs: input.buttonInputs,
    },
  )
}

export async function sendCustomerBroadcastRequest(input: {
  customerId: string
  name: string
  idempotencyKey: string
  draftId?: string
  recipientIds: string[]
  filters: BroadcastAudienceFilters
  channels: BroadcastChannel[]
  emailSubject?: string
  emailPreheader?: string
  message: string
  files: File[]
  emailHtml?: string
  emailContentPadding?: boolean
  buttons?: BroadcastReplyButton[]
  whatsappTemplate?: { name: string; language: string; bodyParameters: string[]; bodyParameterNames?: string[]; headerImage: boolean }
}): Promise<BroadcastSendResult> {
  const body = new FormData()
  body.append('name', input.name.trim())
  body.append('idempotencyKey', input.idempotencyKey)
  if (input.draftId) body.append('draftId', input.draftId)
  body.append('recipientIds', JSON.stringify(input.recipientIds))
  body.append('locationIds', JSON.stringify(input.filters.locationIds))
  body.append('activity', input.filters.activity)
  for (const key of ['attendedSessions', 'remainingSessions', 'contractId', 'contractLocationId', 'purchaseLocationId', 'status', 'purchasedProductId'] as const) {
    body.append(key, JSON.stringify(input.filters[key] ?? []))
  }
  body.append('channels', JSON.stringify(input.channels))
  if (input.emailSubject?.trim()) body.append('emailSubject', input.emailSubject.trim())
  if (input.emailPreheader?.trim()) body.append('emailPreheader', input.emailPreheader.trim())
  body.append('message', input.message)
  if (input.emailHtml) body.append('emailHtml', input.emailHtml)
  body.append('emailContentPadding', String(input.emailContentPadding ?? false))
  if (input.buttons?.length) body.append('buttons', JSON.stringify(input.buttons))
  if (input.whatsappTemplate) {
    body.append('whatsappTemplateName', input.whatsappTemplate.name)
    body.append('whatsappTemplateLanguage', input.whatsappTemplate.language)
    body.append('whatsappTemplateBodyParameters', JSON.stringify(input.whatsappTemplate.bodyParameters))
    body.append('whatsappTemplateBodyParameterNames', JSON.stringify(input.whatsappTemplate.bodyParameterNames ?? []))
    body.append('whatsappTemplateHeaderImage', String(input.whatsappTemplate.headerImage))
  }
  input.files.forEach((file) => body.append('files', file, file.name))

  return apiClient.post<BroadcastSendResult>(
    `/messaging/broadcast/customers/${input.customerId}/send`,
    body,
  )
}

export async function sendCustomerBroadcastTestEmailRequest(input: {
  customerId: string
  to: string
  subject: string
  preheader?: string
  message: string
  emailHtml?: string
  emailContentPadding?: boolean
  files: File[]
}): Promise<{ queued: boolean; to: string; unsubscribeLinkIncluded: boolean }> {
  const body = new FormData()
  body.append('to', input.to.trim())
  body.append('subject', input.subject.trim())
  if (input.preheader?.trim()) body.append('preheader', input.preheader.trim())
  body.append('message', input.message)
  if (input.emailHtml) body.append('emailHtml', input.emailHtml)
  body.append('emailContentPadding', String(input.emailContentPadding ?? false))
  input.files.forEach((file) => body.append('files', file, file.name))
  return apiClient.post(`/messaging/broadcast/customers/${input.customerId}/test-email`, body)
}
