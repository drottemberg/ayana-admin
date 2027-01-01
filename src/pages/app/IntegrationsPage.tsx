import { finishStripeRequest, listIntegrationsRequest } from '@/features/integrations/api'
import { StripeSetupDrawer } from '@/features/integrations/StripeSetupDrawer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DataTableFilter, DataTableState } from '@/components/data-table'
import { DataTableAsync } from '@/components/data-table'
import { createPageHeaderAction, PageHeader } from '@/components/ui/page-header'
import type { DropdownActionItem } from '@/components/ui/dropdown-menu'
import { Modals } from '@/providers/modal'
import { toast } from 'sonner'
import { queryClient } from '@/lib/query-client'
import { getAppMode } from '@/features/app/app-mode'
import { useConnect } from '@/features/app/use-connect'
import {
  deleteIntegrationRequest,
  loadIntegrationRows,
  setIntegrationEnabledRequest,
  syncPartnerRevenuesRequest,
  type CustomerIntegration,
} from '@/features/integrations/api'
import { getIntegrationColumns } from '@/features/integrations/integration-columns'
import { IntegrationEditDrawer } from '@/features/integrations/IntegrationEditDrawer'
import { ClassPassSetupDrawer } from '@/features/integrations/ClassPassSetupDrawer'
import { EgymSetupDrawer } from '@/features/integrations/EgymSetupDrawer'
import { Egym2SetupDrawer } from '@/features/integrations/Egym2SetupDrawer'

export default function IntegrationsPage() {
  const { session } = useConnect()
  const customerId = session?.currentOrganization?.isCustomer ? session.currentOrganization.id : ''
  const canCreate = Boolean(session?.permissions.integrations?.create)
  const canEdit = Boolean(session?.permissions.integrations?.edit)
  const canDelete = Boolean(session?.permissions.integrations?.delete)
  const [integration, setIntegration] = useState<CustomerIntegration | null>(null)
  const [setupIntegration, setSetupIntegration] = useState<CustomerIntegration | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [fullHistoryMode, setFullHistoryMode] = useState(false)
  const [syncingRevenueId, setSyncingRevenueId] = useState('')
  const openSetup = useCallback((row: CustomerIntegration, preview = false, fullHistory = false) => { setSetupIntegration(row); setPreviewMode(preview); setFullHistoryMode(fullHistory); setSetupOpen(true) }, [])
  const syncRevenue = useCallback(async (row: CustomerIntegration) => {
    setSyncingRevenueId(row.id)
    try {
      const result = await syncPartnerRevenuesRequest(customerId, row.id)
      toast.success(`Revenue sync complete: ${result.created} new row(s) created from ${result.checked} partner records.`)
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not sync partner revenue.') }
    finally { setSyncingRevenueId('') }
  }, [customerId])
  const columns = useMemo(() => getIntegrationColumns(canEdit ? (row) => { if (row.mfaRequired) { setIntegration(row); setDrawerOpen(true) } else openSetup(row) } : undefined), [canEdit, openSetup])
  const loadData = useCallback((state: DataTableState<CustomerIntegration>) => loadIntegrationRows(customerId, state), [customerId])
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['integrations', customerId] }) }

  const [stripeStart, setStripeStart] = useState(false)
  const processed = useRef(false)
  useEffect(() => {
    if (!customerId || processed.current || getAppMode() !== 'customer') return
    const url = new URL(window.location.href)
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    const setup = url.searchParams.get('setup') === 'stripe'
    if (!setup && !(state && (code || url.searchParams.has('error')))) return
    processed.current = true
    for (const key of ['state', 'code', 'scope', 'error', 'error_description', 'setup']) url.searchParams.delete(key)
    window.history.replaceState(window.history.state, '', url)
    if (!setup && !code) { toast.info('Stripe connection cancelled.'); return }
    void (async () => {
      let connectedId: string | undefined
      if (code && state) {
        connectedId = (await finishStripeRequest(code, state)).integrationId
        await queryClient.invalidateQueries({ queryKey: ['integrations', customerId] })
        toast.success('Stripe account connected.')
      }
      const row = (await listIntegrationsRequest(customerId)).find(item => item.provider === 'STRIPE' && (!connectedId || item.id === connectedId))
      if (row) openSetup(row)
      else if (canCreate) { setStripeStart(true); setIntegration(null); setDrawerOpen(true) }
    })().catch(error => toast.error(error instanceof Error ? error.message : 'Could not open Stripe setup.'))
  }, [customerId, canCreate, openSetup])

  const toggle = async (row: CustomerIntegration) => {
    try {
      await setIntegrationEnabledRequest(customerId, row.id, !row.isEnabled)
      await refresh()
      toast.success(row.isEnabled ? 'Integration disabled.' : 'Integration enabled.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update integration.') }
  }
  const remove = async (row: CustomerIntegration) => {
    const confirmed = await Modals.confirm({ operation: `delete integration “${row.name}”`, okButtonProps: { variant: 'destructive' } })
    if (!confirmed) return
    try {
      await deleteIntegrationRequest(customerId, row.id)
      await refresh()
      toast.success('Integration deleted.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete integration.') }
  }
  const getRowCommands = (row: CustomerIntegration): DropdownActionItem[] => row.provider === 'STRIPE' ? [
    { label: 'View Stripe setup', onClick: () => openSetup(row) },
    ...(canEdit && row.username ? [{ label: row.isEnabled ? 'Disable' : 'Enable', onClick: () => void toggle(row) }] : []),
  ] : [
    ...(canEdit ? [
      { label: 'Edit', onClick: () => { setIntegration(row); setDrawerOpen(true) } },
      ...(row.setupComplete ? [{ label: 'Edit setup', onClick: () => openSetup(row) }] : []),
      ...(row.provider === 'CLASSPASS' && row.setupComplete ? [{ label: 'Preview and sync', onClick: () => openSetup(row, true) }] : []),
      ...(row.provider === 'CLASSPASS' && row.setupComplete && row.isEnabled ? [{ label: 'Resync all history', onClick: () => openSetup(row, true, true) }] : []),
      ...(row.provider === 'EGYM2' && row.setupStarted ? [{ label: row.setupComplete ? 'Preview and sync' : 'Continue setup', onClick: () => openSetup(row, row.setupComplete) }] : []),
      ...(row.provider === 'EGYM2' && row.setupComplete && row.isEnabled ? [{ label: 'Resync all history', onClick: () => openSetup(row, true, true) }] : []),
      ...(['CLASSPASS', 'EGYM', 'EGYM2'].includes(row.provider) && row.setupComplete ? [{ label: syncingRevenueId === row.id ? 'Syncing revenue…' : 'Sync revenue', disabled: syncingRevenueId === row.id, onClick: () => void syncRevenue(row) }] : []),
      { label: row.isEnabled ? 'Disable' : 'Enable', onClick: () => void toggle(row) },
    ] : []),
    ...(canDelete ? [{ label: 'Delete', variant: 'destructive' as const, onClick: () => void remove(row) }] : []),
  ]
  const filters: DataTableFilter<CustomerIntegration>[] = [
    { id: 'status', label: 'Status', column: 'isEnabled', options: ['Enabled', 'Disabled'], getValue: (row) => row.isEnabled ? 'Enabled' : 'Disabled' },
  ]

  if (getAppMode() === 'admin') {
    return <><PageHeader title="Integrations" subtitle="Open a customer profile to manage its integrations." /></>
  }

  if (!customerId) {
    return <><PageHeader title="Integrations" subtitle="Select an active customer to manage its integrations." /></>
  }

  return <>
    <PageHeader
      title="Integrations"
      subtitle="Manage booking services and payment accounts."
      primaryAction={canCreate && customerId ? createPageHeaderAction('Add integration', () => { setStripeStart(false); setIntegration(null); setDrawerOpen(true) }) : undefined}
    />
    <section className="space-y-4 p-4 md:p-6">
      <DataTableAsync
        key={customerId || 'integrations'}
        queryKey={['integrations', customerId]}
        loadData={loadData}
        refetchOnMount="always"
        tableKey="integrations.customer"
        columns={columns}
        searchPlaceholder="Search integrations"
        searchColumns={['name', 'provider', 'username']}
        filters={filters}
        getRowCommands={getRowCommands}
        loadingMessage="Loading integrations..."
        emptyMessage="No integrations added yet."
        errorMessage="Could not load integrations."
      />
    </section>
    {customerId ? <IntegrationEditDrawer initialProvider={stripeStart ? 'STRIPE' : undefined} customerId={customerId} integration={integration} open={drawerOpen} onOpenChange={setDrawerOpen} onSaved={() => { setDrawerOpen(false); void refresh() }} /> : null}
    {setupIntegration?.provider === 'STRIPE' && <StripeSetupDrawer key={setupIntegration.id} customerId={customerId} integration={setupIntegration} open={setupOpen} onOpenChange={setSetupOpen} canEdit={canEdit} canConnect={canCreate} />}
    {setupIntegration?.provider === 'EGYM' ? <EgymSetupDrawer customerId={customerId} integration={setupIntegration} open={setupOpen} onOpenChange={setSetupOpen} onSaved={() => { setSetupOpen(false); void refresh() }} /> : null}
    {setupIntegration?.provider === 'EGYM2' ? <Egym2SetupDrawer onVerify={() => { setSetupOpen(false); setIntegration({ ...setupIntegration, mfaRequired: true }); setDrawerOpen(true); void refresh() }} customerId={customerId} integration={setupIntegration} open={setupOpen} startAtPreview={previewMode} fullHistory={fullHistoryMode} onOpenChange={setSetupOpen} onSaved={() => { setSetupOpen(false); void refresh() }} /> : null}
    {setupIntegration?.provider === 'CLASSPASS' ? <ClassPassSetupDrawer customerId={customerId} integration={setupIntegration} open={setupOpen} startAtPreview={previewMode} fullHistory={fullHistoryMode} onOpenChange={setSetupOpen} onSaved={() => { setSetupOpen(false); void refresh() }} /> : null}
  </>
}
