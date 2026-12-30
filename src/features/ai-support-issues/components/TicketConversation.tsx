import { TicketAttachmentLink } from './TicketAttachmentLink'
import type { ReactNode } from 'react'
import Message01Icon from '@hugeicons/core-free-icons/Message01Icon'
import { ConversationEvent, ConversationMessage, ConversationHistory } from '@/components/app/Conversation'
import { labelStatus } from '../presentation'
import { t } from '../i18n'
import type { AiSupportIssueDetails } from '../types'
import { DetailCard } from '@/components/app/DetailCard'

export function TicketConversation({ issue, children }: { issue: AiSupportIssueDetails; children: ReactNode }) {
  const user = issue.userName || issue.userEmail || t('Client')
  const activities = issue.activities
  const history = (issue.conversation ?? []).filter(message =>
    (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string' && message.content.trim(),
  )
  const last = history[history.length - 1]
  const includesInput = last?.role === 'user' && last.content === issue.userInput
  return <DetailCard className="h-full min-h-0" icon={Message01Icon} title={t('Conversation')}>
    <ConversationHistory label={t('Conversation')}>
      {history.map((message, index) => (
        <ConversationMessage key={JSON.stringify([message.id, message.role, message.createdAt, message.content, history.slice(0, index).filter(previous => previous.content === message.content).length])} name={message.role === 'user' ? user : t('Assistant')} tone={message.role === 'assistant' ? 'assistant' : 'incoming'}
          date={typeof message.createdAt === 'string' ? message.createdAt : undefined}>{String(message.content)}</ConversationMessage>
      ))}
      {issue.userInput && !includesInput && <ConversationMessage name={user} date={issue.createdAt}>{issue.userInput}</ConversationMessage>}
      {issue.assistantResponse && <ConversationMessage name={t('Assistant')} date={issue.createdAt} tone="assistant">{issue.assistantResponse}</ConversationMessage>}
      <ConversationEvent date={issue.createdAt}>{t('Ticket created')}</ConversationEvent>
      {activities.map(activity => {
        const author = activity.author ? [activity.author.firstName, activity.author.lastName].join(' ') : t('Support')
        const content = activity.content ?? ''
        if (activity.type === 'CUSTOMER_REPLY') return <ConversationMessage key={activity.id} name={user} date={activity.createdAt}>
          {content}
          {activity.attachments?.map(file => <TicketAttachmentLink key={file.id} issueId={issue.id} file={file} />)}
        </ConversationMessage>
        if (activity.type === 'MESSAGE_SENT') return <ConversationMessage key={activity.id} name={author} date={activity.createdAt} tone="outgoing">
          {content.replace(/^(Email sent to [^\n]+\nSubject: [^\n]+|Message sent via [^\n]+)\n\n/, '')}
        </ConversationMessage>
        if (activity.type === 'RESOLUTION' && (!content.trim() || activities.some(item => item.type === 'MESSAGE_SENT' && item.content?.endsWith('\n\n' + content)))) return null
        if (activity.type === 'NOTE' || activity.type === 'RESOLUTION') return (
          <ConversationMessage key={activity.id} tone="private" date={activity.createdAt}
            name={`${activity.type === 'NOTE' ? t('Internal note') : t('Resolution')} · ${author}`}>
            {content}
          </ConversationMessage>
        )
        return <ConversationEvent key={activity.id} date={activity.createdAt}>{activity.type === 'ASSIGNMENT' ? (activity.toValue ? t('Assigned by {{author}}', { author }) : t('Unassigned')) : labelStatus(activity.toValue ?? activity.type)}</ConversationEvent>
      })}
    </ConversationHistory>
    {children}
  </DetailCard>
}
