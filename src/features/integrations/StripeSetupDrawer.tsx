import { Input } from '@/components/ui/input'
import { saveStripeFeeRequest } from './api'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { SelectInput } from '@/components/ui/select-input'
import { AppDrawer } from '@/components/app/AppDrawer'
import { Button } from '@/components/ui/button'
import { FormError } from '@/components/form-error'
import { createIntegrationRequest, getStripeSetupRequest, saveStripeLocationsRequest, type CustomerIntegration } from './api'

type Props = {
  customerId: string
  integration: CustomerIntegration
  open: boolean
  canEditFee?: boolean
  canEdit?: boolean
  canConnect: boolean
  onOpenChange: (open: boolean) => void
}

export function StripeSetupDrawer({ customerId, integration, open, canEditFee, canEdit, canConnect, onOpenChange }: Props) {
  const status = useQuery({
    queryKey: ['integrations', customerId, 'stripe', integration.id],
    queryFn: () => getStripeSetupRequest(customerId, integration.id),
    enabled: open,
    refetchOnWindowFocus: false,
    retry: false,
  })
  const connect = useMutation({
    mutationFn: () => createIntegrationRequest(customerId, { provider: 'STRIPE' }),
    onSuccess: result => {
      if (typeof result.authorizationUrl === 'string') window.location.assign(result.authorizationUrl)
    },
  })
  const client = useQueryClient()
  const [percent, setPercent] = useState<string>()
  const commission = useMutation({
    mutationFn: (basisPoints: number) => saveStripeFeeRequest(customerId, integration.id, basisPoints),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['integrations', customerId] })
      toast.success('Commission saved.')
      onOpenChange(false)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const [draft, setDraft] = useState<string[] | null>(null)
  const data = status.data
  const selected = draft ?? data?.locations.filter(location => location.selected).map(location => location.id) ?? []
  const available = data?.locations.filter(location => !location.assignedTo) ?? []
  const assigned = data?.locations.filter(location => location.assignedTo) ?? []
  const close = () => {
    setDraft(null)
    onOpenChange(false)
  }
  const save = useMutation({
    mutationFn: () => saveStripeLocationsRequest(customerId, integration.id, selected),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['integrations', customerId] })
      toast.success('Stripe setup saved.')
      close()
    },
  })
  return <AppDrawer open={open} onOpenChange={next => { if (!next) { setDraft(null); setPercent(undefined) }; onOpenChange(next) }} title="Set up Stripe Connect" description={`Map each location to the Stripe account that receives its payments.`} contentClassName="sm:max-w-3xl">
    {({ containerRef }) => <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
      {status.isLoading && <p className="text-sm text-muted-foreground">Loading Stripe setup…</p>}
      <dl className="grid grid-cols-2 gap-3 rounded-lg border p-4 text-sm">
        {!canEditFee && <><dt>Platform commission</dt><dd className="text-right font-medium">{(integration.stripeFeeBasisPoints ?? 0) / 100}%</dd></>}
        {data && <>
          <dt>Stripe account</dt><dd className="break-all text-right">{data.accountId ?? 'Not connected'}</dd>
          {data.accountId && <>
            <dt>Business details</dt><dd className="text-right">{data.submitted ? 'Submitted' : 'Incomplete'}</dd>
            <dt>Payments</dt><dd className="text-right">{data.charges ? 'Enabled' : 'Pending'}</dd>
            <dt>Payouts</dt><dd className="text-right">{data.payouts ? 'Enabled' : 'Pending'}</dd>
          </>}
        </>}
      </dl>
      {canEditFee && <form className="flex items-end gap-3 rounded-lg border p-4" onSubmit={event => {
        event.preventDefault()
        if (percent && !commission.isPending) commission.mutate(Math.round(Number(percent) * 100))
      }}>
        <label className="grid gap-2 text-sm font-medium">
          Platform commission (%)
          <Input type="number" min="0" max="100" step="0.01" required disabled={commission.isPending}
            value={percent ?? (integration.stripeFeeBasisPoints ?? 0) / 100}
            onChange={event => setPercent(event.target.value)} />
        </label>
        <Button type="submit" disabled={!percent || commission.isPending}>Save commission</Button>
      </form>}
      {data?.accountId && <>
        {selected.map((locationId, index) => {
          const options = available.filter(location => location.id === locationId || !selected.includes(location.id))
          return <section key={index} className="space-y-4 rounded-lg border border-border p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
              <SelectInput label={`Location`} value={locationId}
                onValueChange={value => setDraft(selected.map((id, i) => i === index ? String(value) : id))}
                items={options.map(location => ({ value: location.id, label: location.name || location.id }))}
                placeholder="Select a location" searchable container={containerRef} disabled={!canEdit || save.isPending} />
              {canEdit && <Button type="button" variant="outline" disabled={save.isPending}
                onClick={() => setDraft(selected.filter((_, i) => i !== index))}>Remove</Button>}
            </div>
          </section>
        })}
        {!data.locations.length && <p className="text-sm text-muted-foreground">No active locations are available for this customer.</p>}
        {canEdit && available.length > 0 && <Button type="button" variant="outline"
          disabled={save.isPending || selected.includes('') || selected.length >= available.length}
          onClick={() => setDraft([...selected, ''])}>Add location</Button>}
        {assigned.map(location => <p key={location.id} className="text-sm text-muted-foreground">
          {location.name} is mapped to {location.assignedTo}. Remove it there first to switch accounts.
        </p>)}
      </>}
      <FormError message={save.error?.message ?? connect.error?.message ?? status.error?.message ?? null} />
      <div className="flex flex-wrap gap-2">
        {canConnect && data && !data.accountId && <Button disabled={connect.isPending} onClick={() => connect.mutate()}>Connect Stripe</Button>}
        {canConnect && data?.accountId && <Button variant="outline" onClick={() => window.open('https://dashboard.stripe.com/', '_blank', 'noopener,noreferrer')}>Manage in Stripe</Button>}
        <Button variant="outline" disabled={status.isFetching} onClick={() => status.refetch()}>{status.isFetching ? 'Checking…' : 'Refresh status'}</Button>
      </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-5">
        <Button type="button" variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button>
        {canEdit && data?.accountId && <Button type="button" disabled={!draft || selected.includes('') || save.isPending}
          onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save setup'}</Button>}
      </div>
    </div>}
  </AppDrawer>
}
