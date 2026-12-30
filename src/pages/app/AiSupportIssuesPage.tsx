import { confirmTicketStatus, ticketStatusActions } from '@/features/ai-support-issues/confirm-ticket-status'
import { showResolutionResult } from '@/features/ai-support-issues/show-resolution-result'
import { t } from '@/features/ai-support-issues/i18n'
import { IssueStatusBadge } from '@/features/ai-support-issues/components/IssueStatusBadge'
import { formatDate, labelType, statuses } from '@/features/ai-support-issues/presentation'
import { ticketCodeColumn, ticketPath } from '@/features/ai-support-issues/columns'
import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { DataTableAsync, type DataTableFilter, type DataTableState } from '@/components/data-table'
import { PageHeader } from '@/components/ui/page-header'
import { useConnect } from '@/features/app/use-connect'
import { getAiSupportIssuesRequest, updateAiSupportIssueRequest } from '@/features/ai-support-issues/api'
import { aiSupportIssueQueryKeys } from '@/features/ai-support-issues/query-keys'
import type { AiSupportIssue, AiSupportIssueType } from '@/features/ai-support-issues/types'
import { getCustomersListRequest } from '@/features/customers/api'
import { NO_VALUE_STR } from '@/constants'

const types: AiSupportIssueType[] = ['UNANSWERED', 'TOOL_FAILURE', 'INTERNAL_ERROR', 'ITERATION_LIMIT']

export default function AiSupportIssuesPage() {
  const [searchParams] = useSearchParams()
  const customerIdFilter = searchParams.get('f.customerId')
  const navigate = useNavigate()
  const legacyId = searchParams.get('issueId')
  const queryClient = useQueryClient()
  const { session } = useConnect()
  const canViewIssues = Boolean(session?.permissions.aiSupportIssues?.view)
  const canEditIssues = Boolean(session?.permissions.aiSupportIssues?.edit)
  const customerFilter: DataTableFilter<AiSupportIssue> = {
    id: 'customerId',
    label: 'Customer',
    column: 'customerId',
    selectionMode: 'single',
    queryFn: async (search) => {
      const customers = await getCustomersListRequest(undefined, search)
      return { items: customers.map((customer) => ({ id: customer.id, label: customer.name })), total: customers.length }
    },
    getValue: (row) => row.customerId,
  }

  const openIssue = (id: string) => navigate(ticketPath(id), {
    state: { backTo: window.location.pathname + window.location.search },
  })

  const setIssueStatus = async (issue: AiSupportIssue, status: 'DISMISSED' | 'RESOLVED') => {
    if (!canEditIssues || !(await confirmTicketStatus(issue, status))) return
    try {
      const result = await updateAiSupportIssueRequest(issue.id, { status })
      await queryClient.invalidateQueries({ queryKey: aiSupportIssueQueryKeys.all })
      if (status === 'RESOLVED') showResolutionResult(result)
      else toast.success(t('Ticket dismissed.'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the issue.')
    }
  }

  const columns = useMemo<ColumnDef<AiSupportIssue>[]>(() => [
    ticketCodeColumn,
    {
      accessorKey: 'createdAt',
      header: 'Created',
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <IssueStatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'type',
      header: 'Type',
      cell: ({ row }) => labelType(row.original.type),
    },
    {
      accessorKey: 'summary',
      header: 'Summary',
      size: 220,
      minSize: 160,
      maxSize: 260,
      cell: ({ row }) => <span className="block max-w-56 whitespace-normal break-words line-clamp-3">{row.original.summary}</span>,
    },
    {
      accessorKey: 'userName',
      header: 'User',
      cell: ({ row }) => row.original.userId ? (
        <Link className="underline-offset-2 hover:underline" to={`/users/${row.original.userId}`} onClick={(event) => event.stopPropagation()}>
          {row.original.userName || row.original.userEmail || row.original.userId}
        </Link>
      ) : row.original.userName || row.original.userEmail || NO_VALUE_STR,
    },
    {
      accessorKey: 'customerName',
      header: 'Customer',
      cell: ({ row }) => row.original.customerId ? (
        <Link className="underline-offset-2 hover:underline" to={`/customers/${row.original.customerId}`} onClick={(event) => event.stopPropagation()}>
          {row.original.customerName || row.original.customerId}
        </Link>
      ) : row.original.customerName || NO_VALUE_STR,
    },
    {
      accessorKey: 'locationName',
      header: 'Location',
      cell: ({ row }) => row.original.locationId ? (
        <Link className="underline-offset-2 hover:underline" to={`/locations/${row.original.locationId}`} onClick={(event) => event.stopPropagation()}>
          {row.original.locationName || row.original.locationId}
        </Link>
      ) : row.original.locationName || NO_VALUE_STR,
    },
    {
      accessorKey: 'channel',
      header: 'Channel',
      cell: ({ row }) => `${row.original.channel ?? 'UNKNOWN'} · ${row.original.appContext}`,
    },
  ], [])

  if (legacyId) return <Navigate replace to={ticketPath(legacyId)} />
  if (!canViewIssues) {
    return <section className="p-6"><p className="text-sm text-muted-foreground">You do not have permission to view AI support issues.</p></section>
  }

  return (
    <>
      <PageHeader title="AI support issues" subtitle="Review unanswered requests and failures from Ayana conversations." />
      <section className="p-4 md:p-6">
        <DataTableAsync
          queryKey={[...aiSupportIssueQueryKeys.all, 'table']}
          loadData={(state: DataTableState<AiSupportIssue>) => getAiSupportIssuesRequest(state)}
          refetchOnMount="always"
          tableKey="ai-support-issues.root"
          initialFilters={customerIdFilter ? { customerId: [customerIdFilter] } : undefined}
          columns={columns}
          searchPlaceholder="Search reference, summary, or user"
          searchColumns={['id', 'shortCode', 'summary', 'userName', 'userEmail', 'customerName']}
          filters={[
            { id: 'status', label: 'Status', column: 'status', options: statuses, getValue: (row) => row.status },
            { id: 'type', label: 'Type', column: 'type', options: types, getValue: (row) => row.type },
            { id: 'appContext', label: 'Context', column: 'appContext', options: ['ADMIN', 'CUSTOMER', 'MEMBER'], getValue: (row) => row.appContext },
            ...(!customerIdFilter ? [customerFilter] : []),
          ]}
          getRowCommands={(row) => [
            ...(canEditIssues ? [
            ...ticketStatusActions(row, status => void setIssueStatus(row, status)),
            ] : []),
            { label: 'View details', onClick: () => openIssue(row.id) },
          ]}
          loadingMessage="Loading support issues..."
          emptyMessage="No AI support issues found."
          errorMessage="Could not load AI support issues."
        />
      </section>

    </>
  )
}
