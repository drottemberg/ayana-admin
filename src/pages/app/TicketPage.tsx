import { PageHeaderIconAction } from '@/components/ui/page-header'
import { confirmTicketStatus, ticketStatusActions } from '@/features/ai-support-issues/confirm-ticket-status'
import { showResolutionResult } from '@/features/ai-support-issues/show-resolution-result'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useDetailQuery } from '@/lib/query-hooks'
import { useLocation, useParams } from 'react-router-dom'
import { TicketSidePanel } from '@/features/ai-support-issues/components/TicketSidePanel'
import { TicketConversation } from '@/features/ai-support-issues/components/TicketConversation'
import { TicketComposer } from '@/features/ai-support-issues/components/TicketComposer'
import { t } from '@/features/ai-support-issues/i18n'
import { toast } from 'sonner'
import { DetailPageLayout } from '@/components/app/detail-page-layout'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { useConnect } from '@/features/app/use-connect'
import { getAiSupportIssueRequest, updateAiSupportIssueRequest } from '@/features/ai-support-issues/api'
import { aiSupportIssueQueryKeys } from '@/features/ai-support-issues/query-keys'
import { ticketPath } from '@/features/ai-support-issues/columns'
import { IssueStatusBadge } from '@/features/ai-support-issues/components/IssueStatusBadge'
import type { AiSupportIssueDetails, AiSupportIssueStatus } from '@/features/ai-support-issues/types'

const listPath = '/agent-support-issues'
export default function TicketPage() {
  const { issueId = '' } = useParams()
  const { session } = useConnect()
  const canView = session?.permissions.aiSupportIssues?.view
  const query = useDetailQuery({
    queryKey: aiSupportIssueQueryKeys.detail(issueId),
    queryFn: () => getAiSupportIssueRequest(issueId),
    enabled: Boolean(issueId && canView),
    refetchOnMount: 'always',
  })
  if (!canView || !query.data) {
    return <PageHeader backTo={listPath} title={!canView ? t('Access denied') : query.isError ? t('Could not load ticket') : t('Loading ticket…')} />
  }
  return <TicketDetails key={issueId} issue={query.data} />
}

function TicketDetails({ issue }: { issue: AiSupportIssueDetails }) {
  const { session } = useConnect()
  const canEdit = Boolean(session?.permissions.aiSupportIssues?.edit)
  const location = useLocation()
  const [saving, setSaving] = useState(false)
  const client = useQueryClient()
  const reference = '#' + (issue.shortCode ?? issue.id)
  const save = async (patch: Parameters<typeof updateAiSupportIssueRequest>[1]) => {
    if (saving || !canEdit) return false
    setSaving(true)
    try {
      const result = await updateAiSupportIssueRequest(issue.id, patch)
      client.setQueryData(aiSupportIssueQueryKeys.detail(issue.id), result)
      void client.invalidateQueries({ queryKey: aiSupportIssueQueryKeys.all })
      if (patch.status === 'RESOLVED') showResolutionResult(result)
      else if (patch.status) toast.success(t('Status updated.'))
      if (patch.resolutionMessage) {
        const email = result.messageDelivery?.find(item => item.channel === 'EMAIL')
        if (!email?.sent) {
          toast.error(email?.error || t('Email delivery could not be confirmed.'))
          return false
        }
        const push = result.messageDelivery?.find(item => item.channel === 'PUSH')
        if (push && !push.sent) toast.warning(t('Email sent. Push notification unavailable.'))
        else toast.success(t('Reply sent.'))
      }
      return true
    } catch (error) {
      if (patch.status) void client.invalidateQueries({ queryKey: aiSupportIssueQueryKeys.detail(issue.id) })
      toast.error(error instanceof Error ? error.message : t('Could not update ticket.'))
      return false
    } finally {
      setSaving(false)
    }
  }
  const changeStatus = async (status: AiSupportIssueStatus) => {
    if (!canEdit || saving || !(await confirmTicketStatus(issue, status))) return
    await save({ status })
  }
  return <DetailPageLayout
    header={{
      title: issue.summary,
      subtitle: <span className="flex items-center gap-3"><Button variant="link" to={ticketPath(issue.id)}>{t('Ticket')} {reference}</Button> <IssueStatusBadge status={issue.status} /></span>,
      backTo: location.state?.backTo ?? listPath,
      commands: canEdit && ticketStatusActions(issue, changeStatus).map(action =>
        <PageHeaderIconAction key={action.status} icon={action.icon} label={action.label} variant="outline"
          disabled={saving} onClick={action.onClick} />,
      ),
    }}
    workspace={{ mainLabel: t('Conversation'), asideLabel: t('Details') }}
    aside={<TicketSidePanel issue={issue} saving={saving} canEdit={canEdit}
      actorId={session?.user.id ? String(session.user.id) : undefined}
      onStatus={status => void changeStatus(status)} onAssign={assignedToUserId => void save({ assignedToUserId })} />}
  >
    <TicketConversation issue={issue}>
      {canEdit && <TicketComposer email={issue.userEmail} saving={saving} save={save} />}
    </TicketConversation>
  </DetailPageLayout>
}
