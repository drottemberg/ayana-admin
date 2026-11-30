import type { ColumnDef } from '@tanstack/react-table'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { DataTableAsync } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { getAccessScanCodeRequest, getAccessScansRequest, type AccessScan } from '@/features/devices/access-api'
import { getLocationFilterOptionsRequest } from '@/features/locations/api'
import { getUserFilterOptionsRequest } from '@/features/users/api'
import { getCustomersListRequest } from '@/features/customers/api'
import { getAppMode } from '@/features/app/app-mode'
import { formatDateTime } from '@/utils/date-utils'

const columns: ColumnDef<AccessScan>[] = [
  { accessorKey: 'createdAt', header: 'Scanned', cell: ({ row }) => formatDateTime(row.original.createdAt) },
  { accessorKey: 'allowed', header: 'Result', cell: ({ row }) => <Badge variant={row.original.allowed ? 'default' : 'destructive'}>{row.original.allowed ? 'Allowed' : 'Denied'}</Badge> },
  { accessorKey: 'reason', header: 'Reason' },
  { accessorKey: 'deviceId', header: 'Device', cell: ({ row }) => row.original.deviceName || row.original.deviceId },
  { accessorKey: 'organizationName', header: 'Location', cell: ({ row }) => row.original.organizationName || '—' },
  { accessorKey: 'userName', header: 'User', cell: ({ row }) => row.original.userId
    ? <Link className="underline-offset-2 hover:underline" to={`/users/${row.original.userId}`}>{row.original.userName || row.original.userId}</Link>
    : '—' },
]

export default function AccessScansPage() {
  const [params] = useSearchParams()
  const [selectedScan, setSelectedScan] = useState<AccessScan | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [codeError, setCodeError] = useState(false)
  const filteredUserId = params.get('f.userId') || ''
  const isAdmin = getAppMode() === 'admin'

  useEffect(() => {
    if (!selectedScan) return
    let cancelled = false
    getAccessScanCodeRequest(selectedScan.id).then(
      (result) => { if (!cancelled) setCode(result.code) },
      () => { if (!cancelled) setCodeError(true) },
    )
    return () => { cancelled = true }
  }, [selectedScan])

  const viewCode = (scan: AccessScan) => {
    setCode(null)
    setCodeError(false)
    setSelectedScan(scan)
  }

  return <>
    <PageHeader title="Access scan logs" />
    <section className="space-y-4 p-4 md:p-6">
      {filteredUserId ? <p className="text-sm text-muted-foreground">Showing scans for <Link className="underline" to={`/users/${filteredUserId}`}>{filteredUserId}</Link> · <Link className="underline" to="/access/scans">Clear user filter</Link></p> : null}
      <DataTableAsync<AccessScan>
        queryKey={['access-scans', filteredUserId]}
        loadData={(state) => getAccessScansRequest(state)}
        tableKey="access.scans"
        columns={columns}
        getRowCommands={(scan) => [{ label: 'View code', onClick: () => viewCode(scan) }]}
        searchPlaceholder="Search by device or reason"
        searchColumns={['deviceId', 'reason']}
        filters={[
          { id: 'allowed', label: 'Result', column: 'allowed', selectionMode: 'single', options: ['true', 'false'], getValue: (scan) => String(scan.allowed) },
          { id: 'locationId', label: 'Location', column: 'organizationId', selectionMode: 'single', queryFn: getLocationFilterOptionsRequest },
          { id: 'userId', label: 'User', column: 'userId', selectionMode: 'single', queryFn: getUserFilterOptionsRequest },
          ...(isAdmin ? [{ id: 'customerId', label: 'Customer', column: 'organizationName' as const,
            selectionMode: 'single' as const, queryFn: async (search: string) => {
              const customers = await getCustomersListRequest(undefined, search)
              return { items: customers.map((customer) => ({ id: customer.id, label: customer.name })), total: customers.length }
            } }] : []),
        ]}
        showPagination
        loadingMessage="Loading scans…"
        emptyMessage="No scans found."
        errorMessage="Could not load scan logs."
      />
    </section>
    <Dialog open={Boolean(selectedScan)} onOpenChange={(open) => { if (!open) setSelectedScan(null) }}>
      <DialogContent className="max-w-sm">
        <DialogHeader showCloseButton>
          <DialogTitle>Scanned code</DialogTitle>
          <DialogDescription>Code received by the device for this scan.</DialogDescription>
        </DialogHeader>
        {codeError ? <p className="text-sm text-destructive">Could not load the scanned code.</p>
          : code === null ? <p className="text-sm text-muted-foreground">Loading code…</p>
            : code === '[dynamic]' ? <p className="text-sm text-muted-foreground">Dynamic QR code. The rotating code is not stored in the scan log.</p>
              : <code className="block break-all rounded-md border bg-muted p-3 text-sm select-all">{code}</code>}
      </DialogContent>
    </Dialog>
  </>
}
