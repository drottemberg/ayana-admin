import { StatusPill } from '@/components/app/StatusPill'
import { labelStatus } from '../presentation'
import type { AiSupportIssueStatus } from '../types'

export function IssueStatusBadge({ status }: { status: AiSupportIssueStatus }) {
  return <StatusPill status={status} label={labelStatus(status)} />
}
