import CheckmarkCircle02Icon from '@hugeicons/core-free-icons/CheckmarkCircle02Icon'
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon'
import { Modals } from '@/providers/modal'
import { t } from './i18n'
import type { AiSupportIssue, AiSupportIssueStatus } from './types'

export async function confirmTicketStatus(issue: AiSupportIssue, status: AiSupportIssueStatus) {
  if (status === issue.status) return false
  if (status !== 'RESOLVED' && status !== 'DISMISSED') return true

  const reference = '#' + (issue.shortCode ?? issue.id)
  const resolved = status === 'RESOLVED'
  return Modals.confirm({
    title: resolved ? t('Resolve ticket {{reference}}?', { reference }) : t('Dismiss ticket {{reference}}?', { reference }),
    content: resolved
      ? t('The client will receive an automatic email and a push notification if available.')
      : t('The ticket will be dismissed without notifying the client.'),
    okText: resolved ? t('Resolve') : t('Dismiss'),
    cancelText: t('Cancel'),
    okButtonProps: { variant: resolved ? 'default' : 'destructive' },
  })
}

export function ticketStatusActions(issue: AiSupportIssue, change: (status: 'RESOLVED' | 'DISMISSED') => void) {
  const actions = [
    { status: 'RESOLVED', label: t('Resolved'), icon: CheckmarkCircle02Icon },
    { status: 'DISMISSED', label: t('Dismissed'), icon: Cancel01Icon },
  ] as const
  return actions.filter(action => action.status !== issue.status).map(action => ({
    ...action,
    onClick: () => void change(action.status),
  }))
}
