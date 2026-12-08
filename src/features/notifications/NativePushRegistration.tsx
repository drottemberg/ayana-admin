import { useEffect } from 'react'
import { App } from '@capacitor/app'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { apiClient, AUTH_TOKEN_REFRESHED_EVENT_NAME } from '@/lib/api-client'
import { useAuth } from '@/providers/use-auth'

const APP_ID = import.meta.env.VITE_APP_ID?.trim()
const DEVICE_ID_KEY = 'ayana.native-push.device-id.v1'
const TOKEN_KEY = `ayana.native-push.token.v1:${APP_ID}`
export const PUSH_REGISTERED_EVENT = 'ayana:native-push-registered'
export const PUSH_REGISTRATION_FAILED_EVENT = 'ayana:native-push-registration-failed'
export const PUSH_DISABLED_EVENT = 'ayana:native-push-disabled'
export const PUSH_ENABLING_EVENT = 'ayana:native-push-enabling'

export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_ID_KEY, id)
  }
  return id
}

export function NativePushRegistration() {
  const { user } = useAuth()
  const accessToken = apiClient.getAuthToken()

  useEffect(() => {
    if (!user || !accessToken || !APP_ID || !Capacitor.isNativePlatform()) return
    const platform = Capacitor.getPlatform()
    if (platform !== 'android' && platform !== 'ios') return

    let cancelled = false
    let isActive = false
    let tokenSyncAllowed = true
    let registering = false
    let tokenListener: PluginListenerHandle | undefined
    let errorListener: PluginListenerHandle | undefined
    let appStateListener: PluginListenerHandle | undefined
    const currentDeviceId = deviceId()

    const syncToken = async (token: string) => {
      if (cancelled || !tokenSyncAllowed) return
      localStorage.setItem(TOKEN_KEY, token)
      await apiClient.post('/messaging/native-push/register', {
        deviceId: currentDeviceId,
        platform,
        token,
        appId: APP_ID,
        culture: apiClient.getCulture(),
        model: navigator.userAgent,
        os: platform,
      })
      isActive = true
      window.dispatchEvent(new Event(PUSH_REGISTERED_EVENT))
    }

    const refreshIfEnabled = async () => {
      if (cancelled || !isActive || registering) return
      const permission = await PushNotifications.checkPermissions()
      if (permission.receive !== 'granted') return
      registering = true
      try {
        const cachedToken = localStorage.getItem(TOKEN_KEY)
        if (cachedToken) await syncToken(cachedToken)
        await PushNotifications.register()
      } catch {
        // The next app resume retries with the cached token.
      } finally {
        registering = false
      }
    }

    void (async () => {
      try {
        tokenListener = await PushNotifications.addListener('registration', ({ value }) => {
          void syncToken(value).catch(() => window.dispatchEvent(new Event(PUSH_REGISTRATION_FAILED_EVENT)))
        })
        errorListener = await PushNotifications.addListener('registrationError', () => {
          window.dispatchEvent(new Event(PUSH_REGISTRATION_FAILED_EVENT))
        })
        appStateListener = await App.addListener('appStateChange', ({ isActive: foregrounded }) => {
          if (foregrounded) void refreshIfEnabled()
        })
        const status = await apiClient.get<{ active: boolean; registered: boolean }>(
          `/messaging/native-push/status?deviceId=${encodeURIComponent(currentDeviceId)}&platform=${platform}&appId=${encodeURIComponent(APP_ID)}`,
        )
        if (cancelled) return
        if (!status.active) {
          let permission = await PushNotifications.checkPermissions()
          if (status.registered !== false && permission.receive !== 'prompt') return
          if (permission.receive === 'prompt') permission = await PushNotifications.requestPermissions()
          if (cancelled || permission.receive !== 'granted') return
        }
        isActive = true
        await refreshIfEnabled()
      } catch {
        // Push registration is optional and must not block app startup.
      }
    })()

    const onTokenRefresh = () => {
      if (!cancelled) void refreshIfEnabled()
    }
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT_NAME, onTokenRefresh)
    const onPushDisabled = () => { isActive = false; tokenSyncAllowed = false }
    const onPushEnabling = () => { tokenSyncAllowed = true }
    window.addEventListener(PUSH_DISABLED_EVENT, onPushDisabled)
    window.addEventListener(PUSH_ENABLING_EVENT, onPushEnabling)

    return () => {
      cancelled = true
      window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT_NAME, onTokenRefresh)
      window.removeEventListener(PUSH_DISABLED_EVENT, onPushDisabled)
      window.removeEventListener(PUSH_ENABLING_EVENT, onPushEnabling)
      void tokenListener?.remove()
      void errorListener?.remove()
      void appStateListener?.remove()
    }
  }, [user?.id, accessToken])

  return null
}
