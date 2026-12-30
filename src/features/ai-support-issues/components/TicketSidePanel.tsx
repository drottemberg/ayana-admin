import SourceCodeIcon from '@hugeicons/core-free-icons/SourceCodeIcon'
import { Diagnostic } from '@/components/app/Diagnostic'
import UserAdd01Icon from '@hugeicons/core-free-icons/UserAdd01Icon'
import UserRemove01Icon from '@hugeicons/core-free-icons/UserRemove01Icon'
import { PageHeaderIconAction } from '@/components/ui/page-header'
import { IssueStatusBadge } from '@/features/ai-support-issues/components/IssueStatusBadge'
import { DetailSidePanel, type DetailPanelSection } from '@/components/app/detail-page-layout'
import { Button } from '@/components/ui/button'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { ticketPath } from '../columns'
import { labelStatus, labelType, statuses } from '../presentation'
import { formatDateTime } from '@/utils/date-utils'
import { t } from '../i18n'
import type { AiSupportIssueDetails, AiSupportIssueStatus } from '../types'

export function TicketSidePanel({ issue, saving, canEdit, actorId, onAssign, onStatus }: {
  issue: AiSupportIssueDetails
  saving: boolean
  canEdit: boolean
  actorId?: string
  onAssign: (id: string | null) => void
  onStatus: (status: AiSupportIssueStatus) => void
}) {
  const assigned = issue.assignee
  const mine = assigned?.id === actorId
  const sections: DetailPanelSection[] = [
    {
      title: t('Client'),
      fields: [
        { label: t('Name'), value: issue.userId
          ? <Button variant="link" to={`/users/${issue.userId}`}>{issue.userName || issue.userEmail || t('View profile')}</Button>
          : issue.userName },
        { label: t('Email'), value: issue.userEmail },
        { label: t('Phone'), value: issue.userPhone },
        { label: t('Customer'), value: issue.customerName },
      ],
    },
    {
      title: t('Ticket'),
      actions: canEdit && actorId && <PageHeaderIconAction
        icon={mine ? UserRemove01Icon : UserAdd01Icon}
        label={mine ? t('Unassign') : t('Assign to me')}
        variant="outline"
        disabled={saving}
        onClick={() => onAssign(mine ? null : actorId)}
      />,
      fields: [
        { label: t('Status'), value: canEdit ? <Select
          value={issue.status}
          disabled={saving}
          onValueChange={value => { if (value && value !== issue.status) onStatus(value) }}
        >
          <SelectTrigger aria-label={t('Status')}><SelectValue>{labelStatus(issue.status)}</SelectValue></SelectTrigger>
          <SelectContent>
            {statuses.map(status => <SelectItem key={status} value={status}>{labelStatus(status)}</SelectItem>)}
          </SelectContent>
        </Select> : <IssueStatusBadge status={issue.status} /> },
        { label: t('Assigned to'), value: assigned ? [assigned.firstName, assigned.lastName].join(' ') : t('Unassigned') },
        { label: t('Issue type'), value: labelType(issue.type) },
        { label: t('Channel'), value: [issue.channel, issue.appContext].filter(Boolean).join(' · ') },
        { label: t('Location'), value: issue.locationName },
        { label: t('Created'), value: formatDateTime(issue.createdAt) },
        ...(issue.resolvedAt ? [{ label: t('Resolved'), value: formatDateTime(issue.resolvedAt) }] : []),
      ],
    },
    {
      title: t('Other tickets'),
      fields: issue.relatedTickets?.length ? issue.relatedTickets.map(ticket => ({
        label: <Button variant="link" size="sm" to={ticketPath(ticket.id)}>#{ticket.shortCode ?? ticket.id}</Button>,
        value: <>{ticket.summary}<div>{formatDateTime(ticket.createdAt)} · {labelStatus(ticket.status)}</div></>,
      })) : [{ label: t('No other tickets') }],
    },
    {
      title: t('Agent diagnostics'),
      icon: SourceCodeIcon,
      fields: [
        { label: t('Tool calls and results'), expandable: true, value: <Diagnostic value={issue.toolTrace} /> },
        {
          label: t('Available tools and agent context'),
          expandable: true,
          value: <Diagnostic value={{
            tools: issue.availableTools,
            context: issue.diagnosticContext,
            provider: issue.llmProvider,
            model: issue.llmModel,
            conversationId: issue.conversationId,
            failure: issue.failureMessage,
            stack: issue.failureStack,
          }} />,
        },
        { label: t('Conversation history'), expandable: true, value: <Diagnostic value={issue.conversation} /> },
      ],
    },
  ]
  return <DetailSidePanel sections={sections} />
}
