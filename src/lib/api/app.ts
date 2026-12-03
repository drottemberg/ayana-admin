import { apiClient } from '@/lib/api-client'
import type { AppConnectDto } from '@/lib/entities/app-connect.entity'
import { getAppMode } from '@/features/app/app-mode'
import { readSelectedOrgId } from '@/features/organizations/storage'

export async function connectAppRequest(): Promise<AppConnectDto> {
  const selectedOrganizationId = readSelectedOrgId()
  const headers = selectedOrganizationId && selectedOrganizationId !== 'MASTER' && getAppMode() === 'customer'
    ? { 'x-org-id': selectedOrganizationId }
    : undefined
  const connection = await apiClient.get<AppConnectDto>('/app/connect', { headers })
  const language = connection.self?.language ?? connection.user?.language
  if (language) apiClient.setCulture(language)
  return connection
}
