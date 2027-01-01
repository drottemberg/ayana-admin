import { apiClient } from '@/lib/api-client'
import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'

export type IntegrationProvider = 'CLASSPASS' | 'EGYM' | 'EGYM2' | 'LASTSPOT' | 'STRIPE'
export type CustomerIntegration = Record<string, unknown> & {
  id: string
  customerId: string
  provider: IntegrationProvider
  stripeFeeBasisPoints?: number
  name: string
  username: string | null
  baseUrl?: string | null
  hasPassword: boolean
  hasApiKey?: boolean
  mfaRequired?: boolean
  maskedEmail?: string
  credentialsUnavailable?: boolean
  isEnabled: boolean
  isDeleted: boolean
  setupCompletedAt: string | null
  lastSyncedAt: string | null
  setupStarted: boolean
  setupComplete: boolean
  mappedLocationsCount: number
  mappedClassesCount: number
  createdAt: string
  updatedAt: string
}
export type CustomerIntegrationInput = {
  provider: IntegrationProvider
  username?: string
  mfaCode?: string
  password?: string
  baseUrl?: string
  apiKey?: string
}
export type ExternalVenue = { id: string; name: string; network?: string | null }
export type ExternalClass = { id: string; name: string }
export type IntegrationSetup = {
  id: string
  provider: IntegrationProvider
  isEnabled: boolean
  setupCompletedAt: string | null
  lastSyncedAt: string | null
  partnerRevenuePerBookingTtc: number | null
  partnerVatRatePercent: number | null
  notifyManagersOnPendingApproval?: boolean
  autoAcceptPendingBookings?: boolean
  venueMappings: Array<{
    id: string
    integrationId: string
    locationId: string
    externalVenueId: string
    externalVenueName: string
    metadata?: { referencePrice?: number; allowedClassTypeIds?: string[]; network?: string } | null
    location: { id: string; name: string }
    classMappings: Array<{ id: string; externalClassId: string; externalClassName: string; classTypeId: string; classType: { id: string; name: string } }>
  }>
  locations?: Array<{ id: string; name: string; classes: Array<{ id: string; name: string }> }>
}
export type SyncPreview = {
  applied: boolean
  previewId?: string
  firstSync: boolean
  fullResync: boolean
  fromDate: string
  throughDate: string
  counts: { usersCreated: number; created: number; updated: number; cancelled: number; deleted: number; skipped: number; schedules: number }
  changes: Array<{ action: 'CREATE' | 'UPDATE' | 'CANCEL'; reservationId: string; name: string; location: string; className: string; date: string }>
  skippedDetails: Array<{ scheduleId: string; reason: string }>
  note: string
}

function customerQuery(customerId: string) { return `?${new URLSearchParams({ customerId })}` }
function route(customerId: string, integrationId: string, suffix = '') {
  return `/integrations/${encodeURIComponent(integrationId)}${suffix}${customerQuery(customerId)}`
}

export function listIntegrationsRequest(customerId: string) {
  return apiClient.get<CustomerIntegration[]>(`/integrations${customerQuery(customerId)}`)
}
export function createIntegrationRequest(customerId: string, input: CustomerIntegrationInput) {
  return apiClient.post<CustomerIntegration>(`/integrations${customerQuery(customerId)}`, input)
}
export function updateIntegrationRequest(customerId: string, integrationId: string, input: CustomerIntegrationInput) {
  return apiClient.patch<CustomerIntegration>(route(customerId, integrationId), input)
}
export function setIntegrationEnabledRequest(customerId: string, integrationId: string, isEnabled: boolean) {
  return apiClient.patch<CustomerIntegration>(route(customerId, integrationId, '/status'), { isEnabled })
}
export function deleteIntegrationRequest(customerId: string, integrationId: string) {
  return apiClient.delete<{ success: boolean }>(route(customerId, integrationId))
}
export function getIntegrationSetupRequest(customerId: string, integrationId: string) {
  return apiClient.get<IntegrationSetup>(route(customerId, integrationId, '/setup'))
}
export function getClassPassVenuesRequest(customerId: string, integrationId: string) {
  return apiClient.get<ExternalVenue[]>(route(customerId, integrationId, '/classpass/venues'))
}
export function getEgym2GymsRequest(customerId: string, integrationId: string) {
  return apiClient.get<ExternalVenue[]>(route(customerId, integrationId, '/egym2/gyms'))
}
export function saveEgym2NotificationSettingsRequest(customerId: string, integrationId: string, settings: { notifyManagersOnPendingApproval?: boolean; autoAcceptPendingBookings?: boolean }) {
  return apiClient.patch<IntegrationSetup>(route(customerId, integrationId, '/egym2/notification-settings'), settings)
}
export function getClassPassClassesRequest(customerId: string, integrationId: string, venueMappingId: string) {
  return apiClient.get<ExternalClass[]>(route(customerId, integrationId, `/classpass/venue-mappings/${encodeURIComponent(venueMappingId)}/classes`))
}
export function saveIntegrationVenuesRequest(customerId: string, integrationId: string, venues: Array<{ locationId: string; externalVenueId: string }>) {
  return apiClient.post<IntegrationSetup>(route(customerId, integrationId, '/setup/venues'), { venues })
}
export function saveEgym2VenueMappingsRequest(customerId: string, integrationId: string, venues: Array<{ locationId: string; externalVenueId: string; network?: string }>) {
  return apiClient.post<IntegrationSetup>(route(customerId, integrationId, '/setup/venues'), { venues })
}
export function saveIntegrationClassesRequest(customerId: string, integrationId: string, classes: Array<{ venueMappingId: string; externalClassId: string; classTypeId: string }>) {
  return apiClient.post<IntegrationSetup>(route(customerId, integrationId, '/setup/classes'), { classes })
}
export function saveEgymLocationMappingsRequest(customerId: string, integrationId: string, locations: Array<{ locationId: string; clubId: string; referencePrice: number; allowedClassTypeIds: string[] }>) {
  return apiClient.post<IntegrationSetup>(route(customerId, integrationId, '/egym/setup/locations'), { locations })
}
export function savePartnerRevenueSettingsRequest(customerId: string, integrationId: string, settings: { partnerRevenuePerBookingTtc?: number; partnerVatRatePercent: number }) {
  return apiClient.post<IntegrationSetup>(route(customerId, integrationId, '/setup/revenue-settings'), settings)
}
export type PartnerRevenueRow = {
  id: string
  sessionId: string
  sessionStartTime: string
  amountTtc: number
  amountHt: number
  vatAmount: number
  currency: string
  amountSource: 'EGYM_CONFIGURED_RATE' | 'CLASSPASS_SYNC'
  status: 'PENDING' | 'PARTIALLY_PAID' | 'PAID'
  paidAmount: number
  settlementAllocations: Array<{ settlementId: string; amount: number }>
}
export type PartnerSettlementRow = {
  id: string
  receivedAt: string
  amount: number
  currency: string
  externalReference: string | null
  note: string | null
  allocatedAmount: number
  allocations: Array<{ partnerRevenueId: string; amount: number }>
}
export function getPartnerRevenuesRequest(customerId: string, integrationId: string) {
  return apiClient.get<PartnerRevenueRow[]>(route(customerId, integrationId, '/partner-revenues'))
}
export function syncPartnerRevenuesRequest(customerId: string, integrationId: string) {
  return apiClient.post<{ checked: number; created: number }>(route(customerId, integrationId, '/partner-revenues/sync'), {})
}
export function getPartnerSettlementsRequest(customerId: string, integrationId: string) {
  return apiClient.get<PartnerSettlementRow[]>(route(customerId, integrationId, '/partner-settlements'))
}
export function createPartnerSettlementRequest(customerId: string, integrationId: string, input: { receivedAt: string; amount: number; currency: string; externalReference?: string; note?: string }) {
  return apiClient.post<PartnerSettlementRow>(route(customerId, integrationId, '/partner-settlements'), input)
}
export function updatePartnerSettlementRequest(customerId: string, integrationId: string, settlementId: string, input: { receivedAt: string; amount: number; currency: string; externalReference?: string; note?: string }) {
  return apiClient.patch<PartnerSettlementRow>(route(customerId, integrationId, `/partner-settlements/${encodeURIComponent(settlementId)}`), input)
}
export function deletePartnerSettlementRequest(customerId: string, integrationId: string, settlementId: string) {
  return apiClient.delete<PartnerSettlementRow[]>(route(customerId, integrationId, `/partner-settlements/${encodeURIComponent(settlementId)}`))
}
export function allocatePartnerSettlementRequest(customerId: string, integrationId: string, settlementId: string, allocations: Array<{ partnerRevenueId: string; amount: number }>) {
  return apiClient.post<PartnerSettlementRow[]>(route(customerId, integrationId, `/partner-settlements/${encodeURIComponent(settlementId)}/allocations`), { allocations })
}
export function previewIntegrationSyncRequest(customerId: string, integrationId: string, fullHistory = false) {
  return apiClient.post<SyncPreview>(route(customerId, integrationId, '/setup/sync/preview'), { fullHistory })
}
export function startIntegrationSyncRequest(customerId: string, integrationId: string, previewId: string) {
  return apiClient.post<SyncPreview>(route(customerId, integrationId, '/setup/sync'), { previewId })
}

export type ClassPassScheduleUpdate = {
  scheduleMappingId: string
  scheduleId: string
  networkReservations: number | string | null
  networkReservationsCap: number | string | null
  totalRevenue: unknown
  isFull: boolean | null
  isCancelled: boolean | null
  isDisabled: boolean | null
}

export type ClassPassScheduleCancelReason =
  | 'INSTRUCTOR_UNWELL_NO_SHOW' | 'OVERBOOKED_CLASS' | 'LOW_ATTENDANCE' | 'SCHEDULE_INCORRECT'
  | 'VENUE_TECHNICAL_ISSUE' | 'WEATHER_CONDITIONS' | 'OTHER'
  | 'POST_INSTRUCTOR_UNWELL_NO_SHOW' | 'POST_OVERBOOKED_CLASS' | 'POST_LOW_ATTENDANCE' | 'POST_SCHEDULE_INCORRECT'
  | 'POST_VENUE_TECHNICAL_ISSUE' | 'POST_WEATHER_CONDITIONS' | 'POST_OTHER'

function classPassScheduleRoute(customerId: string, integrationId: string, scheduleMappingId: string, action: string) {
  return route(customerId, integrationId, `/classpass/schedules/${encodeURIComponent(scheduleMappingId)}/${action}`)
}

export function updateClassPassScheduleSpotsRequest(customerId: string, integrationId: string, scheduleMappingId: string, change: 'ADD' | 'REMOVE', count: number) {
  return apiClient.post<ClassPassScheduleUpdate>(classPassScheduleRoute(customerId, integrationId, scheduleMappingId, 'spots'), { change, count })
}

export function setClassPassScheduleFullRequest(customerId: string, integrationId: string, scheduleMappingId: string, isFull: boolean) {
  return apiClient.post<ClassPassScheduleUpdate>(classPassScheduleRoute(customerId, integrationId, scheduleMappingId, 'full'), { isFull })
}

export function enableClassPassScheduleRequest(customerId: string, integrationId: string, scheduleMappingId: string) {
  return apiClient.post<ClassPassScheduleUpdate>(classPassScheduleRoute(customerId, integrationId, scheduleMappingId, 'enable'), {})
}

export function cancelClassPassScheduleRequest(customerId: string, integrationId: string, scheduleMappingId: string, reason: ClassPassScheduleCancelReason, message?: string) {
  return apiClient.post<ClassPassScheduleUpdate>(classPassScheduleRoute(customerId, integrationId, scheduleMappingId, 'cancel'), { reason, message, internalMessage: 'Cancelled through Ayana.' })
}

export function refreshClassPassScheduleInsightsRequest(customerId: string, integrationId: string, scheduleMappingId: string) {
  return apiClient.post<ClassPassScheduleUpdate>(classPassScheduleRoute(customerId, integrationId, scheduleMappingId, 'refresh-insights'), {})
}

export async function loadIntegrationRows(customerId: string, state: DataTableState<CustomerIntegration>): Promise<DataTableAsyncResult<CustomerIntegration>> {
  const all = await listIntegrationsRequest(customerId)
  const terms = state.search.trim().toLocaleLowerCase()
  const statuses = state.filters.isEnabled ?? []
  const filtered = all.filter((item) => {
    const matchesSearch = !terms || [item.name, item.provider, item.username, item.baseUrl].some((value) => value?.toLocaleLowerCase().includes(terms))
    const status = item.isEnabled ? 'Enabled' : 'Disabled'
    return matchesSearch && (!statuses.length || statuses.includes(status))
  })
  const pageSize = state.pagination.pageSize
  const start = state.pagination.pageIndex * pageSize
  return { items: filtered.slice(start, start + pageSize), count: filtered.length, pageCount: Math.ceil(filtered.length / pageSize) }
}

export function getIntegrationProviderLabel(provider: IntegrationProvider) {
  return ({ CLASSPASS: 'ClassPass', EGYM: 'EGYM Wellpass', EGYM2: 'EGYM Wellpass portal', STRIPE: 'Stripe Connect', LASTSPOT: 'LastSpot' })[provider]
}

export interface StripeSetup {
  locations: Array<{ id: string; name: string; selected: boolean; assignedTo: string | null }>
  accountId: string | null
  charges?: boolean
  payouts?: boolean
  submitted?: boolean
}

export function getStripeSetupRequest(customerId: string, id: string) {
  return apiClient.get<StripeSetup>(route(customerId, id, '/stripe/status'))
}

export function finishStripeRequest(code: string, state: string) {
  return apiClient.post<{ integrationId: string }>('/integrations/stripe/callback', { code, state })
}

export function saveStripeFeeRequest(customerId: string, id: string, basisPoints: number) {
  return apiClient.patch<{ basisPoints: number }>(route(customerId, id, '/stripe/fee'), { basisPoints })
}

export function saveStripeLocationsRequest(customerId: string, id: string, locationIds: string[]) {
  return apiClient.patch<{ count: number }>(route(customerId, id, '/stripe/locations'), { locationIds })
}

export function removeStripeIntegrationRequest(customerId: string, integrationId: string) {
  return apiClient.delete<{ success: boolean }>(route(customerId, integrationId, '/stripe'))
}
