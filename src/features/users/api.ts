import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { SortOrder, toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'
import {
  UserRole,
  type CreateUserPayload,
  type InviteUserPayload,
  type UpdateUserDetailsPayload,
  type User,
  type UserStatus,
} from '@/types/user'
import type { CustomerMembershipInput, CustomerMembershipRecord, StaffRole, StoreScope } from '@/types/membership'
import { apiClient } from '@/lib/api-client'
import type { Customer } from '@/types/customer'

type MemberPermissionRecord = {
  organizationId?: string
  role?: string | null
  position?: string | null
}

type MemberRecord = {
  organizationId?: string
  orgName?: string | null
  position?: string | null
  role?: string | null
  permissions?: Record<string, MemberPermissionRecord>
}

type UserRecord = {
  id: string
  firstName: string | null
  lastName: string | null
  email: string | null
  emailVerifiedAt?: string | null
  invalidEmail?: boolean
  invalidAt?: string | null
  newsletterEnabled?: boolean
  pushNotificationsEnabled?: boolean
  emailNotificationsEnabled?: boolean
  phone?: string | null
  preferences?: Record<string, unknown> | null
  role?: User['role'] | null
  position?: string | null
  permissions?: User['permissions'] | null
  customerId?: string | null
  source?: string | null
  customer?: Customer | null
  status?: UserStatus
  isActive?: boolean
  isDeleted?: boolean
  isStaff?: boolean
  hasMemberPassword?: boolean
  staffRole?: StaffRole | null
  customerMemberships?: CustomerMembershipRecord[] | null
  memberships?: UserMembershipRecord[] | null
  createdAt?: string | null
  updatedAt?: string | null
  activitySummary?: User['activitySummary']
  noteCount?: number
  members?: Record<string, MemberRecord>
}

export type UserMarketingPreference = {
  customerId: string
  customerName: string
  optedIn: boolean
  optedOut: boolean
  customerOptedOut: boolean
  optedOutAt: string | null
  source: string | null
}

export type CreateCustomerUserPayload = {
  firstName: string
  lastName: string
  email?: string
  phone?: string
  memberPassword?: string
  newsletterEnabled?: boolean
  pushNotificationsEnabled?: boolean
  emailNotificationsEnabled?: boolean
}

export type UserMergeCandidate = { id: string; firstName: string; lastName: string; email: string | null; phone: string | null }
export type UserMergePreview = {
  source: UserMergeCandidate
  target: UserMergeCandidate
  counts: Record<string, number>
  conflicts: string[]
  warnings: string[]
}

export function getUserMergeCandidatesRequest(search: string) {
  return apiClient.get<UserMergeCandidate[]>(`/users/merge-candidates?search=${encodeURIComponent(search)}`)
}

export function previewUserMergeRequest(targetUserId: string, sourceUserId: string) {
  return apiClient.post<UserMergePreview>(`/users/${encodeURIComponent(targetUserId)}/merge/preview`, { sourceUserId })
}

export function mergeUsersRequest(targetUserId: string, sourceUserId: string) {
  return apiClient.post<{ sourceUserId: string; targetUserId: string; counts: Record<string, number> }>(
    `/users/${encodeURIComponent(targetUserId)}/merge`, { sourceUserId })
}

type UserMembershipRecord = {
  customerId: string
  customerName?: string
  role: CustomerMembershipRecord['role']
  position?: string | null
  locationScope?: StoreScope
  locations?: Array<{ locationId: string; locationName?: string; role?: CustomerMembershipRecord['role'] }>
  storeScope?: StoreScope
  stores?: Array<{ storeId: string; storeName?: string; role?: CustomerMembershipRecord['role'] }>
}

const USERS_LIST_URL = '/users/list'

function toUser(user: UserRecord): User {
  const memberList = Object.values(user.members ?? {})
  const firstMember = memberList[0]

  const permissions: User['permissions'] = []
  for (const member of memberList) {
    for (const [orgId, perm] of Object.entries(member.permissions ?? {})) {
      permissions.push({
        organizationId: perm.organizationId ?? orgId,
        role: (perm.role as UserRole | null) ?? null,
        parentId: member.organizationId ?? undefined,
      })
    }
  }

  const memberOrganizations = memberList.map((m) => m.orgName).filter(Boolean) as string[]
  const customerMemberships = (user.customerMemberships ?? user.memberships)?.map((membership) => {
    const locationScope = membership.locationScope ?? membership.storeScope ?? 'ALL'
    const locations =
      membership.locations ??
      membership.stores?.map((store) => ({
        locationId: store.storeId,
        locationName: store.storeName,
        role: store.role,
      })) ??
      []
    const stores =
      membership.stores ??
      locations.map((location) => ({
        storeId: location.locationId,
        storeName: location.locationName,
        role: location.role,
      }))

    return {
      ...membership,
      locationScope,
      locations,
      storeScope: membership.storeScope ?? locationScope,
      stores,
    }
  })

  return {
    id: user.id,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    email: user.email ?? '',
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    invalidEmail: user.invalidEmail ?? false,
    invalidAt: user.invalidAt ?? null,
    newsletterEnabled: user.newsletterEnabled ?? true,
    pushNotificationsEnabled: user.pushNotificationsEnabled ?? true,
    emailNotificationsEnabled: user.emailNotificationsEnabled ?? true,
    phone: user.phone ?? undefined,
    preferences: user.preferences ?? null,
    position: firstMember?.position ?? user.position ?? undefined,
    customerId: user.customerId ?? undefined,
    source: user.source ?? 'DIRECT',
    customer: user.customer ?? undefined,
    status: user.status ?? undefined,
    isActive: user.isActive ?? undefined,
    isDeleted: user.isDeleted ?? undefined,
    isStaff: user.isStaff ?? undefined,
    hasMemberPassword: user.hasMemberPassword ?? false,
    staffRole: user.staffRole ?? undefined,
    customerMemberships,
    role: ((firstMember?.role ?? user.role) as UserRole | null) ?? UserRole.MEMBER,
    permissions: permissions.length > 0 ? permissions : Array.isArray(user.permissions) ? user.permissions : [],
    memberOrganizations: memberOrganizations.length > 0 ? memberOrganizations : undefined,
    createdAt: user.createdAt ?? '',
    updatedAt: user.updatedAt ?? '',
    activitySummary: user.activitySummary ?? null,
    noteCount: user.noteCount ?? 0,
  }
}

export function toUsersTableResult(result: ApiListResult<UserRecord>): DataTableAsyncResult<User> {
  return toDataTableResult({
    ...result,
    items: result.items.map(toUser),
  })
}

export function toUsersListPayload(tableState: DataTableState<User>, hiddenFilters?: Record<string, unknown>) {
  const f = tableState.filters as Record<string, string[] | undefined>
  const filters = {
    organizationId: f.customerId,
    ...hiddenFilters,
  }

  const payload = toApiListDto(
    {
      ...tableState,
      filters: Object.fromEntries(Object.entries(tableState.filters).filter(([key]) => key !== 'customerId')),
    },
    filters,
  )
  return tableState.sorting.length || !['users', 'staff'].includes(String(hiddenFilters?.userDirectory ?? ''))
    ? payload
    : { ...payload, orderBy: 'name', order: SortOrder.asc }
}

export const usersListConfig = {
  url: USERS_LIST_URL,
  toPayload: toUsersListPayload,
  toResult: (result: ApiListResult<unknown>) => toUsersTableResult(result as ApiListResult<UserRecord>),
}

export async function getUsersListRequest(): Promise<User[]> {
  const result = await apiClient.post<ApiListResult<UserRecord>>(USERS_LIST_URL, {
    limit: 100,
    orderBy: 'createdAt',
    order: SortOrder.desc,
  })

  return result.items.map(toUser)
}

export async function getUserFilterOptionsRequest(search: string, page = 1) {
  const result = await apiClient.post<ApiListResult<UserRecord>>(USERS_LIST_URL, {
    search: search.trim() || undefined,
    page,
    limit: 20,
    orderBy: 'firstName',
    order: SortOrder.asc,
  })
  return {
    items: result.items.map((user) => ({
      id: user.id,
      label: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || user.phone || user.id,
    })),
    total: result.total,
  }
}

export async function getUserDirectoryFilterOptionsRequest(
  filter: 'attendedSessions' | 'remainingSessions' | 'contractId' | 'contractLocationId' | 'purchaseLocationId' | 'purchasedProductId',
  search: string,
  page = 1,
  customerId?: string,
) {
  return apiClient.post<{ items: { id: string; label: string }[]; total: number }>('/users/directory-filter-options', {
    filter, search: search.trim(), page, customerId,
  })
}

export async function getUsersRequest(
  tableState: DataTableState<User>,
  hiddenFilters?: Record<string, unknown>,
): Promise<DataTableAsyncResult<User>> {
  const result = await apiClient.post<ApiListResult<UserRecord>>(
    usersListConfig.url,
    usersListConfig.toPayload(tableState, hiddenFilters),
  )

  return toUsersTableResult(result)
}

export async function getUserRequest(userId: string): Promise<User> {
  return toUser(await apiClient.get<UserRecord>(`/users/${userId}`))
}

export async function getUserMarketingPreferencesRequest(userId: string): Promise<{ items: UserMarketingPreference[] }> {
  return apiClient.get<{ items: UserMarketingPreference[] }>(`/users/${userId}/marketing-preferences`)
}

export async function updateUserMarketingPreferenceRequest(
  userId: string,
  input: { customerId: string; optedOut: boolean },
): Promise<{ customerId: string; optedIn: boolean; optedOut: boolean; optedOutAt: string | null; source: string | null }> {
  return apiClient.patch<{ customerId: string; optedIn: boolean; optedOut: boolean; optedOutAt: string | null; source: string | null }>(`/users/${userId}/marketing-preferences`, input)
}

export async function createUserRequest(payload: CreateUserPayload): Promise<User> {
  const user = await apiClient.post<UserRecord>('/users', payload)

  return toUser(user)
}

export async function createCustomerUserRequest(payload: CreateCustomerUserPayload): Promise<User> {
  const user = await apiClient.post<UserRecord>('/users', payload)

  return toUser(user)
}

export async function checkInviteUserRequest(email: string): Promise<{ user?: User | null; type?: string | null }> {
  const result = await apiClient.post<ApiListResult<UserRecord>>(USERS_LIST_URL, {
    search: email,
    limit: 1,
    orderBy: 'createdAt',
    order: SortOrder.desc,
  })
  const user = result.items.find((item) => item.email?.toLowerCase() === email.trim().toLowerCase())

  return {
    user: user ? toUser(user) : null,
    type: user ? 'existing' : 'new',
  }
}

export async function inviteUserRequest(payload: InviteUserPayload): Promise<User> {
  const existing = await checkInviteUserRequest(payload.email)
  if (existing.user) return existing.user

  const user = await apiClient.post<UserRecord>('/users', {
    email: payload.email,
    position: payload.position,
    role: payload.role,
    permissions: payload.permissions,
  })

  return toUser(user)
}

export async function updateUserRequest(userId: string, payload: CreateUserPayload): Promise<User> {
  const user = await apiClient.patch<UserRecord>(`/users/${userId}`, {
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email,
    phone: payload.phone,
    newsletterEnabled: payload.newsletterEnabled,
    pushNotificationsEnabled: payload.pushNotificationsEnabled,
    emailNotificationsEnabled: payload.emailNotificationsEnabled,
    position: payload.position,
    role: payload.role,
    permissions: payload.permissions,
  })

  return toUser(user)
}

// Details are updated through UpdateUserDto. Role/permissions are handled by their dedicated
// updateStaff/updateCustomerMembership calls.
export async function updateUserDetailsRequest(userId: string, payload: UpdateUserDetailsPayload): Promise<User> {
  const user = await apiClient.patch<UserRecord>(`/users/${userId}`, payload)

  return toUser(user)
}

export async function updateStaff(userId: string, payload: { staffRole: StaffRole }): Promise<void> {
  await apiClient.patch<void>(`/users/${userId}/staff`, payload)
}

export async function updateCustomerMembership(userId: string, payload: CustomerMembershipInput): Promise<void> {
  await apiClient.patch<void>(`/users/${userId}/customer`, payload)
}

export async function deleteUserRequest(userId: string): Promise<void> {
  await apiClient.delete(`/users/${userId}`)
}

export async function activateUserRequest(userId: string): Promise<User> {
  return toUser(await apiClient.patch<UserRecord>(`/users/${userId}`, { isActive: true }))
}

export async function deactivateUserRequest(userId: string): Promise<User> {
  return toUser(await apiClient.patch<UserRecord>(`/users/${userId}`, { isActive: false }))
}

// Super-admin only (backend enforces staffRole === SUPER_ADMIN, ADMIN app context) — forces a
// new temp password on the target user and emails it to them directly, no reset link involved.
export async function resetUserPasswordRequest(userId: string): Promise<void> {
  await apiClient.post(`/users/${userId}/reset-password`)
}
