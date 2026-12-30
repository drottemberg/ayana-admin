import { t } from './i18n'
export { formatDateTime as formatDate } from '@/utils/date-utils'
import type { AiSupportIssueStatus, AiSupportIssueType } from './types'

export const statuses: AiSupportIssueStatus[] = ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'DISMISSED']

export function labelStatus(status: string) {
  const labels: Record<string, string> = {
    OPEN: t('Open'), IN_PROGRESS: t('In progress'), WAITING_FOR_USER: t('Waiting for client'),
    RESOLVED: t('Resolved'), DISMISSED: t('Dismissed'),
  }
  return labels[status] ?? status.replaceAll('_', ' ')
}

export function labelType(type: AiSupportIssueType) {
  return ({ UNANSWERED: t('Unanswered'), TOOL_FAILURE: t('Tool failure'), INTERNAL_ERROR: t('Internal error'), ITERATION_LIMIT: t('Agent stuck') })[type]
}
