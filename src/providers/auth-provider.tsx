import { Capacitor } from '@capacitor/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createPasswordRequest,
  exchangeInstructorAccessRequest,
  forgotPasswordRequest,
  loginRequest,
  logoutRequest,
  signupRequest,
} from '@/lib/api/auth'
import { AuthContext, type AuthContextValue } from '@/providers/auth-context'
import { appQueryKeys } from '@/features/app/query-keys'
import { saveSelectedOrgId } from '@/features/organizations/storage'
import { connectAppRequest } from '@/lib/api/app'
import { apiClient, AUTH_SESSION_CLEARED_EVENT_NAME, AUTH_TOKEN_REFRESHED_EVENT_NAME, ApiError } from '@/lib/api-client'
import { AppConnectEntity } from '@/lib/entities/app-connect.entity'
import { getLocalStorage, removeLocalStorage, setLocalStorage } from '@/utils/storage-utils'

const RESET_TOKEN_KEY = 'reset_token'
const DEFAULT_ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000
const REFRESH_EARLY_BY_MS = 60 * 1000

function getRefreshDelay(token: string | null): number {
  if (!token) return DEFAULT_ACCESS_TOKEN_TTL_MS - REFRESH_EARLY_BY_MS
  try {
    const payload = token.split('.')[1]
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
    const decoded = JSON.parse(window.atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))) as {
      exp?: number
    }
    if (typeof decoded.exp === 'number') {
      return Math.max(0, decoded.exp * 1000 - Date.now() - REFRESH_EARLY_BY_MS)
    }
  } catch {
    // Use the configured access-token lifetime when the token cannot be decoded.
  }
  return DEFAULT_ACCESS_TOKEN_TTL_MS - REFRESH_EARLY_BY_MS
}

export function AuthProvider({ children }: React.PropsWithChildren) {
  const queryClient = useQueryClient()
  const [authVersion, setAuthVersion] = useState(0)
  const [sessionInvalidated, setSessionInvalidated] = useState(false)
  const [accessHandoffReady, setAccessHandoffReady] = useState(false)
  const accessHandoffTask = useRef<Promise<void> | null>(null)
  const token = apiClient.getAuthToken()
  const hasToken = Boolean(token)
  const hasSession = hasToken || Boolean(apiClient.getRefreshToken())
  const connectQuery = useQuery({
    queryKey: appQueryKeys.connect,
    queryFn: connectAppRequest,
    enabled: accessHandoffReady && !sessionInvalidated,
    retry: (failureCount, error) => !(error instanceof ApiError && error.status === 401) && failureCount < 2,
  })
  const session = useMemo(
    () => (!sessionInvalidated && connectQuery.data ? new AppConnectEntity(connectQuery.data) : null),
    [connectQuery.data, sessionInvalidated],
  )
  const user = session?.user.toJson() ?? null
  // Keep protected routes mounted on their current URL until the optional
  // one-time access handoff has been checked and app.connect has resolved.
  // Otherwise a refresh briefly looks unauthenticated while connect is gated,
  // sending the router through /login and back to the home page.
  // A refresh token alone is enough to restore the access token through
  // /app/connect. Keep protected routes mounted until that request finishes;
  // otherwise they briefly see an unauthenticated user and redirect to login.
  const isLoading = !accessHandoffReady || (hasSession && !sessionInvalidated && connectQuery.isLoading)

  useEffect(() => {
    const originalHash = window.location.hash.replace(/^#/, '')
    const parts = originalHash.split('&')
    const params = new URLSearchParams(parts.filter((part) => !part.startsWith('module-')).join('&'))
    const accessId = params.get('staffAccessId')
    const accessCode = params.get('staffAccessCode')
    const cleanHandoffFromUrl = () => {
      const remaining = parts.filter((part) => !part.startsWith('staffAccessId=') && !part.startsWith('staffAccessCode='))
      const nextHash = remaining.length ? `#${remaining.join('&')}` : ''
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${nextHash}`)
    }

    if (!accessId || !accessCode) {
      setAccessHandoffReady(true)
      return
    }

    if (accessHandoffTask.current) return
    accessHandoffTask.current = (async () => {
      try {
        const handoff = await exchangeInstructorAccessRequest(accessId, accessCode)
        queryClient.clear()
        apiClient.setTokens(handoff.token, handoff.refreshToken)
        saveSelectedOrgId(handoff.organizationId)
      } catch {
        apiClient.clearTokens()
      } finally {
        cleanHandoffFromUrl()
        setAccessHandoffReady(true)
      }
    })()
  }, [queryClient])

  useEffect(() => {
    if (!session) return

    session.syncSelectedOrganization()
  }, [session])

  useEffect(() => {
    const handleTokenRefresh = () => setAuthVersion((version) => version + 1)
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT_NAME, handleTokenRefresh)
    return () => window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT_NAME, handleTokenRefresh)
  }, [])

  useEffect(() => {
    const handleSessionCleared = () => {
      setSessionInvalidated(true)
      setAuthVersion((version) => version + 1)
    }
    window.addEventListener(AUTH_SESSION_CLEARED_EVENT_NAME, handleSessionCleared)
    return () => window.removeEventListener(AUTH_SESSION_CLEARED_EVENT_NAME, handleSessionCleared)
  }, [])

  useEffect(() => {
    if (sessionInvalidated) queryClient.clear()
  }, [queryClient, sessionInvalidated])

  useEffect(() => {
    if (!hasToken || !apiClient.getRefreshToken()) return
    let timer: number | undefined
    let cancelled = false

    const scheduleRefresh = (delay: number) => {
      timer = window.setTimeout(async () => {
        if (cancelled) return
        const refreshed = await apiClient.refreshSession()
        if (!refreshed && !cancelled && apiClient.getAuthToken() && apiClient.getRefreshToken()) {
          scheduleRefresh(30 * 1000)
        }
      }, delay)
    }

    const resume = () => {
      if (document.visibilityState !== 'visible' || cancelled) return
      if (timer !== undefined) window.clearTimeout(timer)
      scheduleRefresh(getRefreshDelay(apiClient.getAuthToken()))
    }

    scheduleRefresh(getRefreshDelay(token))
    if (Capacitor.isNativePlatform()) document.addEventListener('visibilitychange', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [hasToken, token, authVersion])

  useEffect(() => {
    if (hasToken) return

    queryClient.setQueryData(appQueryKeys.connect, null)
  }, [hasToken, queryClient])

  // Keep this state local to trigger a render when apiClient token state changes.
  void authVersion

  const refreshAppSession = async () => {
    const dto = await connectAppRequest()
    const session = new AppConnectEntity(dto)
    session.syncSelectedOrganization()
    queryClient.setQueryData(appQueryKeys.connect, dto)

    return session
  }

  const loginMutation = useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) => loginRequest(email, password),
    onSuccess: async (response) => {
      setSessionInvalidated(false)
      if (response.organizationId) saveSelectedOrgId(response.organizationId)
      await refreshAppSession()
      setAuthVersion((version) => version + 1)
    },
  })

  const signupMutation = useMutation({
    mutationFn: ({
      requestId,
      email,
      phone,
      firstName,
      lastName,
      password,
    }: {
      requestId: string | undefined
      email: string
      phone: string
      firstName: string
      lastName: string
      password: string
    }) => signupRequest(requestId, { email, phone, firstName, lastName, password }),
    onSuccess: async () => {
      setSessionInvalidated(false)
      await refreshAppSession()
      setAuthVersion((version) => version + 1)
    },
  })

  const forgotPasswordMutation = useMutation({
    mutationFn: (email: string) => forgotPasswordRequest(email),
    onSuccess: (resetToken) => {
      if (resetToken) {
        setLocalStorage(RESET_TOKEN_KEY, resetToken)
      }
    },
  })

  const createPasswordMutation = useMutation({
    mutationFn: ({ resetToken, password }: { resetToken: string; password: string }) =>
      createPasswordRequest(resetToken, password),
    onSuccess: () => {
      removeLocalStorage(RESET_TOKEN_KEY)
    },
  })

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: !isLoading && Boolean(token && user),
      login: async (email, password) => {
        const response = await loginMutation.mutateAsync({ email, password })
        return response.mustChangePassword === true
      },
      signup: async (requestId, email, phone, firstName, lastName, password) => {
        await signupMutation.mutateAsync({ requestId, email, phone, firstName, lastName, password })
      },
      logout: async () => {
        try {
          await logoutRequest()
        } catch {
          // Local logout should still clear stale sessions when the API is unavailable.
        }
        apiClient.clearTokens()
        setSessionInvalidated(true)
        setAuthVersion((version) => version + 1)
      },
      requestPasswordReset: async (email) => {
        return forgotPasswordMutation.mutateAsync(email)
      },
      completePasswordReset: async (password, tokenFromParam) => {
        const resetToken = tokenFromParam ?? getLocalStorage<string>(RESET_TOKEN_KEY)

        if (!resetToken) {
          throw new Error('Reset session expired. Please request password reset again.')
        }

        await createPasswordMutation.mutateAsync({ resetToken, password })
      },
    }),
    [
      createPasswordMutation,
      forgotPasswordMutation,
      isLoading,
      loginMutation,
      queryClient,
      signupMutation,
      token,
      user,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
