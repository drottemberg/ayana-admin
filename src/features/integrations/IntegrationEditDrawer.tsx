import { getAppMode } from '@/features/app/app-mode'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { AppDrawer } from '@/components/app/AppDrawer'
import { FormError } from '@/components/form-error'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SelectInput } from '@/components/ui/select-input'
import {
  createIntegrationRequest,
  updateIntegrationRequest,
  type CustomerIntegration,
  type CustomerIntegrationInput,
} from './api'

export function IntegrationEditDrawer({
  customerId,
  integration,
  open,
  onOpenChange,
  onSaved,
  initialProvider,
}: {
  initialProvider?: CustomerIntegrationInput['provider']
  customerId: string
  integration: CustomerIntegration | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [provider, setProvider] = useState<CustomerIntegrationInput['provider']>('CLASSPASS')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [destination, setDestination] = useState('')
  const [code, setCode] = useState('')
  const showCode = provider === 'EGYM2' && (integration?.mfaRequired || destination)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setProvider(integration?.provider ?? initialProvider ?? 'CLASSPASS')
    setUsername(integration?.username ?? '')
    setPassword('')
    setDestination('')
    setCode('')
    setBaseUrl(integration?.baseUrl ?? '')
    setApiKey('')
    setFormError(null)
  }, [integration?.id, open, initialProvider])

  const submit = async (resend = false) => {
    if (provider === 'CLASSPASS' && (!username.trim() || ((!integration || integration.credentialsUnavailable) && !password.trim()))) {
      setFormError('Enter the ClassPass username and password.')
      return
    }
    if (provider === 'EGYM' && (!baseUrl.trim() || ((!integration || integration.credentialsUnavailable) && !apiKey.trim()))) {
      setFormError('Enter the EGYM base URL and API key.')
      return
    }
    if (provider === 'EGYM2' && (!username.trim() || ((!integration || integration.credentialsUnavailable) && !password.trim()))) {
      setFormError('Enter the EGYM username and password.')
      return
    }
    setFormError(null)
    const input: CustomerIntegrationInput = {
      provider,
      ...(provider === 'EGYM2' && !resend && code.trim() ? { mfaCode: code.trim() } : {}),
      ...(provider === 'CLASSPASS' ? { username: username.trim(), ...(password.trim() ? { password } : {}) } : {}),
      ...(provider === 'EGYM2' ? { username: username.trim(), ...(password.trim() ? { password } : {}) } : {}),
      ...(provider === 'EGYM' ? { baseUrl: baseUrl.trim(), ...(apiKey.trim() ? { apiKey } : {}) } : {}),
    }
    setSaving(true)
    try {
      const result = integration
        ? await updateIntegrationRequest(customerId, integration.id, input)
        : await createIntegrationRequest(customerId, input)
      if (provider === 'STRIPE') {
        if (typeof result.authorizationUrl !== 'string') throw new Error('Stripe connection unavailable.')
        window.location.assign(result.authorizationUrl)
        return
      }
      if (result.mfaRequired) {
        setDestination(result.maskedEmail || 'your EGYM email address')
        setCode('')
        return
      }
      toast.success(`${provider === 'EGYM' ? 'EGYM' : provider === 'EGYM2' ? 'EGYM Wellpass portal' : 'ClassPass'} credentials verified and saved.`)
      onSaved()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not verify integration credentials.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={showCode ? 'Verify EGYM email' : integration ? 'Edit integration' : 'Add integration'}
      description={provider === 'STRIPE' ? 'Authorize your studio account on Stripe.' : showCode ? "Verify your email to access EGYM bookings." : "Choose a service and enter its credentials. We test them before saving."}
      contentClassName="sm:max-w-xl"
    >
      {({ containerRef }) => (
        <form onSubmit={(event) => { event.preventDefault(); void submit() }} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {integration?.credentialsUnavailable ? <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Saved credentials cannot be read. Enter new credentials and save to restore this integration.</p> : null}
            <SelectInput
              label="Service"
              value={provider}
              onValueChange={(value) => { setDestination(''); setCode(''); setProvider(String(value) as CustomerIntegrationInput['provider']) }}
              items={[
                { value: 'STRIPE', label: 'Stripe Connect', disabled: getAppMode() === 'admin' },
                { value: 'CLASSPASS', label: 'ClassPass' },
                { value: 'EGYM', label: 'EGYM Wellpass' },
                { value: 'EGYM2', label: 'EGYM Wellpass portal' },
                { value: 'LASTSPOT', label: 'LastSpot · coming soon', disabled: true },
              ]}
              disabled={Boolean(integration)}
              container={containerRef}
            />
            {provider === 'STRIPE' && <div className="space-y-2 rounded-lg border p-4">
              <h3 className="text-sm font-semibold">Stripe Connect</h3>
              <p className="text-sm text-muted-foreground">Sign in to Stripe with your studio account or create one. Stripe will bring you back to the integrations page after authorization.</p>
            </div>}
            {(provider === 'CLASSPASS' || provider === 'EGYM2') && !showCode ? (
              <div className="space-y-5 rounded-lg border border-border p-4">
                <div>
                  <h3 className="text-sm font-semibold">{provider === 'EGYM2' ? 'EGYM Wellpass portal credentials' : 'ClassPass credentials'}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Credentials are encrypted before storage and tested when you save.</p>
                </div>
                <label className="grid gap-1.5 text-sm font-medium">
                  Username
                  <Input disabled={saving} value={username} onChange={(event) => { setUsername(event.target.value); setDestination(''); setCode(''); setFormError(null) }} autoComplete="username" required />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Password {integration && integration.hasPassword ? <span className="font-normal text-muted-foreground">(saved; leave blank to keep it)</span> : null}
                  <Input disabled={saving} type="password" value={password} onChange={(event) => { setPassword(event.target.value); setDestination(''); setCode(''); setFormError(null) }} autoComplete={integration ? 'new-password' : 'current-password'} required={!integration || integration.credentialsUnavailable} />
                </label>
              </div>
            ) : null}
            {showCode ? (
              <div className="space-y-2 rounded-lg border p-4">
                <label className="grid gap-1.5 text-sm font-medium">
                  EGYM verification code
                  <span role="status" className="text-xs font-normal text-muted-foreground">
                    {destination ? `Code sent to ${destination}` : 'Enter the six-digit code from EGYM or request one below.'}
                  </span>
                  <Input autoFocus placeholder="000000" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} disabled={saving} onChange={(event) => { setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6)); setFormError(null) }} required />
                </label>
                <Button type="button" variant="outline" disabled={saving} onClick={() => {
                  setCode('')
                  void submit(true)
                }}>{destination ? 'Resend code' : 'Send code by email'}</Button>
              </div>
            ) : null}
            {provider === 'EGYM' ? (
              <div className="space-y-5 rounded-lg border border-border p-4">
                <div>
                  <h3 className="text-sm font-semibold">EGYM Wellpass credentials</h3>
                  <p className="mt-1 text-xs text-muted-foreground">The API key is encrypted before storage. We verify it before saving.</p>
                </div>
                <label className="grid gap-1.5 text-sm font-medium">
                  Base URL
                  <Input type="url" value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setFormError(null) }} placeholder="https://…" required />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  API key {integration?.hasApiKey ? <span className="font-normal text-muted-foreground">(saved; leave blank to keep it)</span> : null}
                  <Input type="password" value={apiKey} onChange={(event) => { setApiKey(event.target.value); setFormError(null) }} autoComplete="new-password" required={!integration || integration.credentialsUnavailable} />
                </label>
              </div>
            ) : null}
            <FormError message={formError} />
          </div>
          <div className="flex justify-end gap-2 border-t border-border p-5">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || (!!showCode && code.length !== 6)}>{provider === 'STRIPE' ? saving ? 'Opening Stripe…' : 'Connect Stripe' : saving ? 'Testing and saving…' : showCode ? 'Verify code and save' : integration ? 'Test and save' : 'Test credentials and save'}</Button>
          </div>
        </form>
      )}
    </AppDrawer>
  )
}
