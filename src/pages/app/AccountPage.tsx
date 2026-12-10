import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'

import { BaseCard } from '@/components/app/BaseCard'
import { FormError } from '@/components/form-error'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { PageHeader } from '@/components/ui/page-header'
import { PasswordInput } from '@/components/ui/password-input'
import { PhoneInput } from '@/components/ui/phone-input'
import { TextInput } from '@/components/ui/text-input'
import { appQueryKeys } from '@/features/app/query-keys'
import { deviceId, PUSH_DISABLED_EVENT, PUSH_ENABLING_EVENT, PUSH_REGISTERED_EVENT, PUSH_REGISTRATION_FAILED_EVENT } from '@/features/notifications/NativePushRegistration'
import { apiClient } from '@/lib/api-client'
import { toast } from 'sonner'
import { normalizePhone, validatePhone } from '@/lib/phone'
import { createPasswordValidator, PASSWORD_RULES } from '@/lib/validators'
import { useAuth } from '@/providers/use-auth'

const accountFormSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.'),
  lastName: z.string().trim().min(1, 'Last name is required.'),
  email: z.string().trim().email('Enter a valid email.'),
  phone: z
    .string()
    .optional()
    .refine((value) => (value ? !validatePhone(value) : true), {
      message: 'Enter a valid phone number.',
    }),
})

type AccountFormValues = z.infer<typeof accountFormSchema>

export default function AccountPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [emailVerificationId, setEmailVerificationId] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailVerificationError, setEmailVerificationError] = useState('')
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false)
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    mode: 'onChange',
    defaultValues: {
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
    },
  })
  const updateAccountMutation = useMutation({
    mutationFn: (payload: { firstName: string; lastName: string; phone?: string | null }) =>
      apiClient.patch('/auth/me', payload),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: appQueryKeys.connect }),
  })

  useEffect(() => {
    reset({
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
    })
  }, [reset, user])

  const submitForm = handleSubmit(async (values) => {
    if (!user) return
    try {
      await updateAccountMutation.mutateAsync({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phone: values.phone ? normalizePhone(values.phone) : null,
      })
      if (values.email.trim().toLowerCase() !== user.email?.toLowerCase()) {
        const result = await apiClient.post<{ verificationId: string }>('/auth/me/email-verification', {
          email: values.email.trim(),
        })
        setEmailVerificationId(result.verificationId)
        setEmailCode('')
        setEmailVerificationError('')
        toast.success('Verification code sent to the new email address.')
      } else {
        toast.success('Profile updated successfully.')
      }
    } catch (error) {
      if (error instanceof Error && !updateAccountMutation.error) {
        setEmailVerificationError(error.message)
      }
    }
  })

  const verifyEmail = async () => {
    setEmailVerificationError('')
    setIsVerifyingEmail(true)
    try {
      const result = await apiClient.post<{ success: boolean; message?: string }>('/auth/me/verify-email', {
        verificationId: emailVerificationId,
        code: emailCode,
      })
      if (!result.success) throw new Error(result.message || 'Email verification failed.')
      await queryClient.invalidateQueries({ queryKey: appQueryKeys.connect })
      setEmailVerificationId('')
      setEmailCode('')
      reset({
        firstName: user?.firstName ?? '',
        lastName: user?.lastName ?? '',
        email: user?.email ?? '',
        phone: user?.phone ?? '',
      })
      toast.success('Email address verified and updated.')
    } catch (error) {
      setEmailVerificationError(error instanceof Error ? error.message : 'Email verification failed.')
    } finally {
      setIsVerifyingEmail(false)
    }
  }

  const errorMessage = updateAccountMutation.error instanceof Error ? updateAccountMutation.error.message : undefined

  return (
    <>
      <PageHeader title="Account" subtitle={user?.email} />
      <section className="space-y-6 p-4 md:p-6">
        <BaseCard className="md:max-w-2xl">
          <form className="grid gap-6" noValidate onSubmit={submitForm}>
            <FieldGroup className="gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput
                  label="First name"
                  placeholder="First name"
                  required
                  disabled={!user || isSubmitting}
                  error={errors.firstName?.message}
                  {...register('firstName')}
                />
                <TextInput
                  label="Last name"
                  placeholder="Last name"
                  required
                  disabled={!user || isSubmitting}
                  error={errors.lastName?.message}
                  {...register('lastName')}
                />
              </div>
              <TextInput
                label="Email"
                type="email"
                placeholder="email@company.com"
                required
                disabled={!user || isSubmitting}
                error={errors.email?.message}
                {...register('email')}
              />
              {emailVerificationId && (
                  <div className="grid gap-3 rounded-lg border p-4">
                  <p className="text-sm text-muted-foreground">Enter the 6-digit code sent to the new email. Your account keeps its current email until this code is verified.</p>
                  <TextInput
                    label="Verification code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={emailCode}
                    onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    error={emailVerificationError || undefined}
                  />
                  <div className="flex justify-end">
                    <Button type="button" size="lg" disabled={emailCode.length !== 6 || isVerifyingEmail} loading={isVerifyingEmail} onClick={verifyEmail}>
                      Verify email
                    </Button>
                  </div>
                </div>
              )}
              <Controller
                control={control}
                name="phone"
                render={({ field, fieldState }) => (
                  <PhoneInput
                    label="Phone number"
                    placeholder="6 12 34 56 78"
                    disabled={!user || isSubmitting}
                    error={fieldState.error?.message}
                    value={field.value}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    name={field.name}
                    ref={field.ref}
                  />
                )}
              />
            </FieldGroup>

            <div className="flex flex-col gap-3">
              <FormError message={errorMessage || (!emailVerificationId ? emailVerificationError : undefined)} />
              <div className="flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={!isDirty || isSubmitting}
                  onClick={() => reset()}
                >
                  Cancel
                </Button>
                <Button type="submit" size="lg" disabled={!user || !isDirty} loading={isSubmitting}>
                  Save
                </Button>
              </div>
            </div>
          </form>
        </BaseCard>

        <PasswordSection hasPassword={user?.hasPassword ?? false} />
        <NotificationSettings userId={user?.id} />
        <BaseCard className="md:max-w-2xl">
          <h2 className="font-semibold">Account deletion</h2>
          <p className="mt-2 text-sm text-muted-foreground">You can request deletion of your Ayana One account and personal data. Studio records required for operations or by law may be retained without your account access.</p>
          <a className="mt-3 inline-block text-sm underline underline-offset-2" href="https://ayana.club/delete-account-one.html" target="_blank" rel="noopener noreferrer">Request account deletion</a>
        </BaseCard>
      </section>
    </>
  )
}

type AccountNotificationSettings = {
  emailNotificationsEnabled: boolean
  channels: Array<{ id: string; channel: string; channelId: string; customerId: string | null; appContext: string; notificationsEnabled: boolean; botUsername: string | null; businessPhoneNumber: string | null; customer: { name: string } | null }>
}

function NotificationSettings({ userId }: { userId?: string | number }) {
  const [busy, setBusy] = useState<string | null>(null)
  const nativePush = Capacitor.isNativePlatform() && Boolean(import.meta.env.VITE_APP_ID?.trim())
  const platform = nativePush ? Capacitor.getPlatform() : ''
  const appId = import.meta.env.VITE_APP_ID?.trim() ?? ''
  const [devicePushActive, setDevicePushActive] = useState(false)
  const [checkingDevicePush, setCheckingDevicePush] = useState(nativePush)
  const query = useQuery({
    queryKey: ['account-notification-settings', userId],
    queryFn: () => apiClient.get<AccountNotificationSettings>('/messaging/account-notification-settings'),
    enabled: Boolean(userId),
  })

  useEffect(() => {
    if (!nativePush || !userId) return
    let cancelled = false
    const refresh = async () => {
      try {
        const [permission, status] = await Promise.all([
          PushNotifications.checkPermissions(),
          apiClient.get<{ active: boolean }>(`/messaging/native-push/status?deviceId=${encodeURIComponent(deviceId())}&platform=${platform}&appId=${encodeURIComponent(appId)}`),
        ])
        if (!cancelled) setDevicePushActive(permission.receive === 'granted' && status.active)
      } catch {
        if (!cancelled) toast.error('Could not load this device’s push status.')
      } finally {
        if (!cancelled) setCheckingDevicePush(false)
      }
    }
    void refresh()
    return () => { cancelled = true }
  }, [userId, nativePush, platform, appId])

  const save = async (path: string, value: Record<string, boolean>) => {
    setBusy(path)
    try {
      await apiClient.patch(path, value)
      await query.refetch()
      toast.success('Notification settings updated.')
    } catch {
      toast.error('Could not update notification settings.')
    } finally {
      setBusy(null)
    }
  }

  const enableNativePush = async (): Promise<boolean> => {
    if (!nativePush) return false
    try {
      let permission = await PushNotifications.checkPermissions()
      if (permission.receive !== 'granted') permission = await PushNotifications.requestPermissions()
      if (permission.receive !== 'granted') {
        toast.error('Allow notifications for AYANA in your device settings to enable them.')
        return false
      }
      window.dispatchEvent(new Event(PUSH_ENABLING_EVENT))
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => finish(new Error('Push registration timed out')), 20000)
        const onRegistered = () => finish()
        const onFailed = () => finish(new Error('Push registration failed'))
        const finish = (error?: Error) => {
          window.clearTimeout(timeout)
          window.removeEventListener(PUSH_REGISTERED_EVENT, onRegistered)
          window.removeEventListener(PUSH_REGISTRATION_FAILED_EVENT, onFailed)
          if (error) reject(error)
          else resolve()
        }
        window.addEventListener(PUSH_REGISTERED_EVENT, onRegistered)
        window.addEventListener(PUSH_REGISTRATION_FAILED_EVENT, onFailed)
        void PushNotifications.register().catch((error: unknown) => finish(error instanceof Error ? error : new Error('Push registration failed')))
      })
      return true
    } catch {
      toast.error('Could not enable push notifications on this device.')
      return false
    }
  }

  const togglePush = async () => {
    setBusy('device-push')
    try {
      if (!devicePushActive) {
        if (await enableNativePush()) {
          setDevicePushActive(true)
          toast.success('Push notifications enabled on this device.')
        }
      } else {
        await apiClient.post('/messaging/native-push/unregister', { deviceId: deviceId(), platform, appId })
        window.dispatchEvent(new Event(PUSH_DISABLED_EVENT))
        setDevicePushActive(false)
        toast.success('Push notifications disabled on this device.')
      }
    } catch {
      toast.error('Could not update push notifications on this device.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <BaseCard className="md:max-w-2xl">
      <h2 className="font-semibold">Notifications</h2>
      {query.isLoading && <p className="mt-3 text-sm text-muted-foreground">Loading notification settings…</p>}
      {query.isError && <p className="mt-3 text-sm text-destructive">Could not load notification settings.</p>}
      {query.data && <div className="mt-4 space-y-4">
        {nativePush && <label className="flex items-center justify-between gap-4">
          <span>Push notifications on this device</span>
          <input type="checkbox" checked={devicePushActive} disabled={busy !== null || checkingDevicePush} onChange={() => void togglePush()} />
        </label>}
        <label className="flex items-center justify-between gap-4">
          <span>Email notifications</span>
          <input type="checkbox" checked={query.data.emailNotificationsEnabled} disabled={busy !== null} onChange={() => void save('/messaging/account-notification-settings', { emailNotificationsEnabled: !query.data?.emailNotificationsEnabled })} />
        </label>
        <div className="border-t pt-4">
          <h3 className="font-medium">Linked channels</h3>
          {query.data.channels.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No linked channels.</p>}
          <div className="mt-3 space-y-3">
            {query.data.channels.map((channel) => <label key={channel.id} className="flex items-center justify-between gap-4">
              <span className="min-w-0 text-sm"><strong>{channel.channel}</strong> · {channel.appContext}{channel.customer?.name ? ` · ${channel.customer.name}` : ' · Platform'}{channel.channel === 'TELEGRAM' ? ` · ${channel.botUsername ? `@${channel.botUsername.replace(/^@/, '')}` : 'Bot Telegram'}` : channel.channel === 'WHATSAPP' ? ` · ${channel.businessPhoneNumber || 'WhatsApp'}` : ''}</span>
              <input type="checkbox" aria-label={`Notifications for ${channel.channel} ${channel.appContext}${channel.customer?.name ? ` ${channel.customer.name}` : ' Platform'}`} checked={channel.notificationsEnabled} disabled={busy !== null} onChange={() => void save(`/messaging/account-notification-settings/channels/${channel.id}`, { notificationsEnabled: !channel.notificationsEnabled })} />
            </label>)}
          </div>
        </div>
      </div>
      }
    </BaseCard>
  )
}

// ─── Password section ──────────────────────────────────────────────────────────

const changePasswordSchema = z
  .object({
    currentPassword: z.string().optional(),
    newPassword: createPasswordValidator(),
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })

type ChangePasswordValues = z.infer<typeof changePasswordSchema>

function PasswordSection({ hasPassword }: { hasPassword: boolean }) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) })

  const passwordValue = watch('newPassword', '')

  const onSubmit = async (values: ChangePasswordValues) => {
    try {
      await apiClient.patch('/auth/password', {
        currentPassword: values.currentPassword || undefined,
        newPassword: values.newPassword,
      })
      reset()
      toast.success(hasPassword ? 'Password updated.' : 'Password added.')
    } catch (error) {
      const msg = error instanceof Error ? error.message : ''
      if (msg.toLowerCase().includes('incorrect')) {
        setError('currentPassword', { message: 'Current password is incorrect.' })
      } else {
        setError('root', { message: msg || 'Failed to update password.' })
      }
    }
  }

  return (
    <BaseCard className="md:max-w-2xl">
      <p className="font-semibold">
        {hasPassword ? 'Change password' : 'Add a password'}
      </p>
      {(
        <form
          className="grid gap-4"
          noValidate
          onSubmit={handleSubmit(onSubmit)}
        >
          <FieldGroup className="gap-4">
            {hasPassword && (
              <PasswordInput
                label="Current password"
                placeholder="Enter your current password"
                required
                error={errors.currentPassword?.message}
                {...register('currentPassword')}
              />
            )}
            <PasswordInput
              label="New password"
              placeholder="Enter your new password"
              required
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            <div>
              <ul className="mb-2 text-sm">
                {PASSWORD_RULES.map((rule) => (
                  <li
                    key={rule.shortLabel}
                    className={rule.regex.test(passwordValue) ? 'text-green-600' : 'text-muted-foreground'}
                  >
                    {rule.regex.test(passwordValue) ? '✓' : '·'} {rule.shortLabel}
                  </li>
                ))}
              </ul>
            </div>
            <PasswordInput
              label="Confirm new password"
              placeholder="Confirm your new password"
              required
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
          </FieldGroup>

          <div className="flex flex-col gap-3">
            <FormError message={errors.root?.message} />
            <div className="flex justify-end">
              <Button type="submit" size="lg" disabled={!isDirty} loading={isSubmitting}>
                {hasPassword ? 'Update password' : 'Add password'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </BaseCard>
  )
}
