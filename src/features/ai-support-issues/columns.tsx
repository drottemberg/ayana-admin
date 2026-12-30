import type { MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { t } from './i18n'
import type { ColumnDef } from '@tanstack/react-table'
import type { AiSupportIssue } from './types'

export const ticketCodeColumn: ColumnDef<AiSupportIssue> = {
  accessorKey: 'shortCode',
  header: t('Ticket #'),
  size: 110,
  minSize: 100,
  enableSorting: false,
  cell: ({ row }) => <Button variant="link" to={ticketPath(row.original.id)} onClick={(event: MouseEvent<HTMLAnchorElement>) => event.stopPropagation()}>
    #{row.original.shortCode ?? row.original.id}
  </Button>,
}

export function ticketPath(id: string) {
  return `/agent-support-issues/${encodeURIComponent(id)}`
}
