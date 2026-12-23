import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'
import { apiClient } from '@/lib/api-client'
import type { ClassBooking, ClassSchedule, ClassSession, ClassType } from '@/types/class-type'

const CLASS_TYPES_LIST_URL = '/class-types/list'

export const classTypesListConfig = {
  url: CLASS_TYPES_LIST_URL,
  toPayload: (tableState: DataTableState<ClassType>, filters?: Record<string, unknown>) =>
    toApiListDto(tableState, filters),
  toResult: (result: ApiListResult<unknown>): DataTableAsyncResult<ClassType> =>
    toDataTableResult(result as ApiListResult<ClassType>),
}

export async function getClassTypesRequest(
  tableState: DataTableState<ClassType>,
  filters?: Record<string, unknown>,
): Promise<DataTableAsyncResult<ClassType>> {
  const result = await apiClient.post<ApiListResult<ClassType>>(
    CLASS_TYPES_LIST_URL,
    classTypesListConfig.toPayload(tableState, filters),
  )
  return toDataTableResult(result)
}

export async function getClassCategoryOptions(search: string, page = 1) {
  const result = await apiClient.post<ApiListResult<ClassType>>(CLASS_TYPES_LIST_URL, {
    page,
    limit: 100,
    search: search.trim() || undefined,
    orderBy: 'category',
    order: 'asc',
  })
  const categories = [...new Set(result.items.map((item) => item.category?.trim()).filter((value): value is string => Boolean(value)))]
  return {
    items: categories.map((category) => ({ id: category, label: category })),
    total: categories.length,
  }
}

export async function getClassFilterOptionsRequest(search: string, page = 1, includeLocation = false) {
  const result = await apiClient.post<ApiListResult<ClassType>>(CLASS_TYPES_LIST_URL, {
    search: search.trim() || undefined,
    page,
    limit: 20,
    orderBy: 'name',
    order: 'asc',
  })
  return {
    items: result.items.map((classType) => ({ id: classType.id, label: includeLocation ? `${classType.name} · ${classType.locationName}` : classType.name })),
    total: result.total,
  }
}

export async function getActiveClassTypeOptionsForLocationRequest(locationId: string, search: string) {
  const result = await apiClient.post<ApiListResult<ClassType>>(CLASS_TYPES_LIST_URL, {
    search: search.trim() || undefined,
    page: 1,
    limit: 100,
    orderBy: 'name',
    order: 'asc',
    filters: { locationId: [locationId], status: ['ACTIVE'] },
  }, { headers: { 'x-org-id': locationId } })
  return result.items
}

export type UpdateClassTypePayload = {
  name: string
  category?: string
  description?: string
  conditions: string | null
  type: ClassType['type']
  duration: number
  maxCapacity: number
  minimumParticipants: number | null
  creditCost: number
}

export type CreateClassTypePayload = Omit<UpdateClassTypePayload, 'category' | 'description'> & {
  category?: string
  description?: string
}

export async function createClassTypeRequest(locationId: string, payload: CreateClassTypePayload) {
  return apiClient.post<ClassType>('/class-types', payload, { headers: { 'x-org-id': locationId } })
}

export async function updateClassTypeRequest(classType: ClassType, payload: UpdateClassTypePayload) {
  return apiClient.patch<ClassType>(`/class-types/${classType.id}?locationId=${encodeURIComponent(classType.locationId)}`, payload)
}

export async function setClassTypeStatusRequest(classType: ClassType, isActive: boolean) {
  return apiClient.patch<ClassType>(
    `/class-types/${classType.id}/status?locationId=${encodeURIComponent(classType.locationId)}`,
    { isActive },
  )
}

export async function getClassTypeLocationOptions(search: string, page = 1) {
  const result = await apiClient.post<ApiListResult<{ id: string; name: string }>>('/locations/list', {
    search: search.trim() || undefined,
    page,
    limit: 20,
    orderBy: 'name',
    order: 'asc',
  })

  return { items: result.items.map((location) => ({ id: location.id, label: location.name })), total: result.total }
}

export async function getClassSessionRequest(id: string, locationId: string) {
  return apiClient.get<ClassSession>(`/class-sessions/${encodeURIComponent(id)}/management`, {
    headers: { 'x-org-id': locationId },
  })
}

export async function resolveClassSessionLocationRequest(id: string) {
  return apiClient.get<{ locationId: string }>(`/class-sessions/${encodeURIComponent(id)}/location`)
}

export async function getAdjacentClassSessionRequest(
  session: Pick<ClassSession, 'id' | 'startTime'>,
  locationId: string,
  direction: 'previous' | 'next',
): Promise<ClassSession | null> {
  const result = await apiClient.post<ApiListResult<ClassSession>>('/class-sessions/list', {
    page: 1,
    limit: 100,
    filters: { locationId: [locationId] },
    ...(direction === 'previous' ? { to: session.startTime } : { from: session.startTime }),
    orderBy: 'startTime',
    order: direction === 'previous' ? 'desc' : 'asc',
  }, { headers: { 'x-org-id': locationId } })

  const adjacent = result.items
    .filter((item) => item.id !== session.id)
    .filter((item) => direction === 'previous'
      ? new Date(item.startTime).getTime() <= new Date(session.startTime).getTime()
      : new Date(item.startTime).getTime() >= new Date(session.startTime).getTime())
    .sort((a, b) => direction === 'previous'
      ? new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
      : new Date(a.startTime).getTime() - new Date(b.startTime).getTime())

  return adjacent[0] ?? null
}

export type UpdateClassSessionPayload = {
  applyToFuture?: boolean
  classTypeId?: string
  startTime?: string
  endTime?: string
  capacity?: number
  coachId?: string | null
  coachName?: string | null
  useScheduleCoach?: boolean
  roomId?: string | null
  useScheduleRoom?: boolean
  createClassPassSchedule?: boolean
  classPassSpots?: number
}

export type LocationCoach = { userId: string; coachName: string }

export async function getLocationCoachesRequest(locationId: string): Promise<LocationCoach[]> {
  const coaches = await apiClient.get<Array<{ userId: string; label: string }>>('/coaches/options', {
    headers: { 'x-org-id': locationId },
  })
  return coaches.map((coach) => ({ userId: coach.userId, coachName: coach.label }))
}

export async function updateClassSessionRequest(id: string, locationId: string, payload: UpdateClassSessionPayload) {
  return apiClient.patch<ClassSession>(`/class-sessions/${encodeURIComponent(id)}`, payload, {
    headers: { 'x-org-id': locationId },
  })
}

export async function updateClassSessionCreditOverrideRequest(id: string, locationId: string, creditCostOverride: number | null) {
  return apiClient.patch<ClassSession>(`/class-sessions/${encodeURIComponent(id)}/credit-cost-override`, { creditCostOverride }, {
    headers: { 'x-org-id': locationId },
  })
}

export type CreateClassSessionPayload = {
  classTypeId: string
  coachId?: string | null
  coachName?: string | null
  roomId?: string | null
  startTime: string
  endTime: string
  capacity?: number
  createClassPassSchedule?: boolean
  classPassSpots?: number
}

export async function getClassPassScheduleAvailabilityRequest(locationId: string, classTypeId: string): Promise<boolean> {
  return apiClient.get<boolean>(`/class-sessions/classpass-availability?classTypeId=${encodeURIComponent(classTypeId)}`, {
    headers: { 'x-org-id': locationId },
  })
}

export async function createClassSessionRequest(locationId: string, payload: CreateClassSessionPayload) {
  return apiClient.post<ClassSession>('/class-sessions', payload, {
    headers: { 'x-org-id': locationId },
  })
}

export async function resumeClassSessionRequest(id: string, locationId: string) {
  return apiClient.patch<ClassSession>(`/class-sessions/${encodeURIComponent(id)}/resume`, {}, {
    headers: { 'x-org-id': locationId },
  })
}

export async function reactivateClassSessionRequest(id: string, locationId: string) {
  return apiClient.patch<ClassSession>(`/class-sessions/${encodeURIComponent(id)}/reactivate`, {}, {
    headers: { 'x-org-id': locationId },
  })
}

export async function withdrawSessionCoachRequest(id: string, locationId: string) {
  return apiClient.post(`/class-sessions/${encodeURIComponent(id)}/request-cover`, {}, {
    headers: { 'x-org-id': locationId },
  })
}

export async function cancelClassSessionRequest(id: string, locationId: string, reason?: string) {
  return apiClient.patch<{ sessionId: string; status: 'CANCELLED'; bookingCount: number; emailsAttempted: number; creditsReturned: number }>(
    `/bookings/session/${encodeURIComponent(id)}/cancel`,
    reason?.trim() ? { reason: reason.trim() } : {},
    { headers: { 'x-org-id': locationId } },
  )
}

export type DeleteClassSessionResult = {
  sessionId: string
  scope: 'THIS' | 'FUTURE'
  sessionsAffected: number
  softDeleted: number
  bookingsCancelled: number
  creditsReturned: number
}

export async function deleteClassSessionRequest(id: string, locationId: string, scope: 'THIS' | 'FUTURE') {
  return apiClient.delete<DeleteClassSessionResult>(
    `/bookings/session/${encodeURIComponent(id)}?scope=${scope}`,
    undefined,
    { headers: { 'x-org-id': locationId } },
  )
}

export async function getClassSessionsRequest(
  tableState: DataTableState<ClassSession>,
  filters?: Record<string, unknown>,
): Promise<DataTableAsyncResult<ClassSession>> {
  const { classTypeId, ...tableFilters } = tableState.filters
  const requestState = { ...tableState, filters: tableFilters }
  const { from, to, endingAfter, ...queryFilters } = filters ?? {}
  const payload = {
    ...classSessionsListConfig.toPayload(requestState, queryFilters),
    ...(typeof from === 'string' ? { from } : {}),
    ...(typeof to === 'string' ? { to } : {}),
    ...(typeof endingAfter === 'string' ? { endingAfter } : {}),
  }
  const selectedClasses = classTypeId?.filter(Boolean) ?? []
  const result = await apiClient.post<ApiListResult<ClassSession>>('/class-sessions/list', {
    ...payload,
    ...(selectedClasses.length === 1 ? { classTypeId: selectedClasses[0] } : {}),
    ...(selectedClasses.length > 1 ? { filters: { ...payload.filters, classTypeId: selectedClasses } } : {}),
  })
  return toDataTableResult(result)
}

export async function getNextClassSessionRequest(customerId?: string, locationId?: string): Promise<ClassSession | null> {
  const result = await apiClient.post<ApiListResult<ClassSession>>('/class-sessions/list', {
    page: 1,
    limit: 1,
    orderBy: 'startTime',
    order: 'asc',
    endingAfter: new Date().toISOString(),
    filters: {
      status: ['SCHEDULED'],
      ...(customerId ? { customerId: [customerId] } : {}),
      ...(locationId ? { locationId: [locationId] } : {}),
    },
  })
  return result.items[0] ?? null
}

export async function searchUpcomingBookableSessionsRequest(locationId: string, search: string) {
  const result = await apiClient.post<ApiListResult<ClassSession>>('/class-sessions/list', {
    page: 1,
    limit: 50,
    search: search.trim() || undefined,
    filters: { locationId: [locationId], status: ['SCHEDULED'] },
    from: new Date().toISOString(),
    orderBy: 'startTime',
    order: 'asc',
  }, { headers: { 'x-org-id': locationId } })
  return result.items
}

export const classSessionsListConfig = {
  url: '/class-sessions/list',
  toPayload: (tableState: DataTableState<ClassSession>, filters?: Record<string, unknown>) =>
    toApiListDto(tableState, filters),
  toResult: (result: ApiListResult<unknown>) => toDataTableResult(result as ApiListResult<ClassSession>),
}

export async function getClassSchedulesRequest(locationId: string): Promise<ClassSchedule[]> {
  return apiClient.get<ClassSchedule[]>('/class-schedules', { headers: { 'x-org-id': locationId } })
}

export type CreateClassSchedulePayload = {
  classTypeId: string
  coachId?: string | null
  coachName?: string | null
  roomId?: string | null
  coachValidFrom?: string
  coachValidUntil?: string
  dayOfWeek: NonNullable<ClassSchedule['dayOfWeek']>
  startHour: number
  startMinute: number
  capacity?: number
  validFrom?: string
  validUntil?: string
  autoGenerateSessions?: boolean
}

export async function createClassScheduleRequest(locationId: string, payload: CreateClassSchedulePayload) {
  return apiClient.post<ClassSchedule>('/class-schedules', payload, { headers: { 'x-org-id': locationId } })
}

export type UpdateClassSchedulePayload = {
  coachId: string | null
  coachName?: string | null
  roomId: string | null
  coachValidFrom: string | null
  coachValidUntil: string | null
  dayOfWeek: NonNullable<ClassSchedule['dayOfWeek']>
  startHour: number
  startMinute: number
  capacity: number | null
  validFrom: string | null
  validUntil: string | null
  autoGenerateSessions: boolean
  isActive: boolean
  pauseFrom: string | null
  pauseUntil: string | null
}

export async function updateClassScheduleRequest(locationId: string, scheduleId: string, payload: Partial<UpdateClassSchedulePayload>) {
  return apiClient.patch<ClassSchedule>(`/class-schedules/${encodeURIComponent(scheduleId)}`, payload, {
    headers: { 'x-org-id': locationId },
  })
}

export async function deleteClassScheduleRequest(locationId: string, scheduleId: string) {
  return apiClient.delete(`/class-schedules/${encodeURIComponent(scheduleId)}`, undefined, { headers: { 'x-org-id': locationId } })
}

export async function generateClassScheduleSessionsRequest(locationId: string, scheduleId: string) {
  return apiClient.post<{ created: number }>(`/class-schedules/${encodeURIComponent(scheduleId)}/generate`, undefined, {
    headers: { 'x-org-id': locationId },
  })
}

export async function getClassBookingsRequest(locationId: string, sessionId: string): Promise<ClassBooking[]> {
  return apiClient.get<ClassBooking[]>(`/bookings/management/session/${encodeURIComponent(sessionId)}`, {
    headers: { 'x-org-id': locationId },
  })
}

export function emailConfirmedSessionParticipantsRequest(locationId: string, sessionId: string, subject: string, message: string) {
  return apiClient.post<{ recipients: number; sent: number; failed: number }>(`/class-sessions/${encodeURIComponent(sessionId)}/email-confirmed`, { subject, message }, {
    headers: { 'x-org-id': locationId },
  })
}

export async function getClassTypeRequest(id: string, locationId: string) {
  return apiClient.get<ClassType>(`/class-types/${encodeURIComponent(id)}`, {
    headers: { 'x-org-id': locationId },
  })
}

export type ClassTypeProductKind = 'REQUIRED' | 'RECOMMENDED'
export type ClassTypeProduct = {
  classTypeId: string
  productId: string
  kind: ClassTypeProductKind
  productName: string
  productTypeName: string | null
  isActive: boolean
  isSellable: boolean
  createdAt: string
  updatedAt: string
}
export type ClassTypeProductOption = { id: string; name: string; productTypeName: string | null }

export async function getClassTypeProductsRequest(classTypeId: string, locationId: string) {
  return apiClient.get<ClassTypeProduct[]>(`/class-types/${encodeURIComponent(classTypeId)}/products`, {
    headers: { 'x-org-id': locationId },
  })
}

export async function getClassTypeProductOptionsRequest(classTypeId: string, locationId: string, search: string) {
  return apiClient.get<ClassTypeProductOption[]>(
    `/class-types/${encodeURIComponent(classTypeId)}/product-options?${new URLSearchParams({ locationId, search })}`,
    { headers: { 'x-org-id': locationId } },
  )
}

export async function addClassTypeProductRequest(classTypeId: string, locationId: string, productId: string, kind: ClassTypeProductKind) {
  return apiClient.post(`/class-types/${encodeURIComponent(classTypeId)}/products?locationId=${encodeURIComponent(locationId)}`, { productId, kind }, {
    headers: { 'x-org-id': locationId },
  })
}

export async function updateClassTypeProductRequest(classTypeId: string, locationId: string, productId: string, kind: ClassTypeProductKind) {
  return apiClient.patch(`/class-types/${encodeURIComponent(classTypeId)}/products/${encodeURIComponent(productId)}?locationId=${encodeURIComponent(locationId)}`, { kind }, {
    headers: { 'x-org-id': locationId },
  })
}

export async function removeClassTypeProductRequest(classTypeId: string, locationId: string, productId: string) {
  return apiClient.delete(`/class-types/${encodeURIComponent(classTypeId)}/products/${encodeURIComponent(productId)}?locationId=${encodeURIComponent(locationId)}`, undefined, {
    headers: { 'x-org-id': locationId },
  })
}
