import { toast } from 'sonner'
import { t } from './i18n'
import type { AiSupportIssueDetails } from './types'

export function showResolutionResult(issue: AiSupportIssueDetails) {
  const email = issue.messageDelivery?.find(item => item.channel === 'EMAIL')
  const push = issue.messageDelivery?.find(item => item.channel === 'PUSH')
  if (!email?.sent) {
    toast.warning(push?.sent ? t('Ticket resolved. Push sent, email unavailable.') : t('Ticket resolved. Email delivery unconfirmed.'))
  } else if (push && !push.sent) {
    toast.warning(t('Ticket resolved. Email sent, push unavailable.'))
  } else {
    toast.success(t('Ticket resolved. Confirmation email sent.'))
  }
}
