import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { listIntegrationsRequest } from './api'

export function StripeHomeAlert({ customerId, canConnect }: { customerId: string; canConnect: boolean }) {
  const { data, isError } = useQuery({
    queryKey: ['integrations', customerId, 'home-stripe'],
    queryFn: async () => (await listIntegrationsRequest(customerId)).filter(row => row.provider === 'STRIPE'),
    retry: false,
  })
  if (data === undefined && !isError) return null
  if (data?.some(row => row.username && row.isEnabled && row.setupComplete)) return null
  const account = data?.find(row => row.username && row.isEnabled) ?? data?.find(row => row.username)

  const message = isError ? 'Unable to check Stripe Connect.'
    : !account?.username ? 'Your studio has no Stripe account connected.'
    : !account.isEnabled ? 'Stripe Connect is disabled for your studio.'
    : 'Choose the locations that use this Stripe account.'
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <span>{message}</span>
      <Button variant="outline" size="sm" to="/integrations?setup=stripe">
        {canConnect && !account?.username && !isError ? 'Connect Stripe' : 'Review integrations'}
      </Button>
    </div>
  )
}
