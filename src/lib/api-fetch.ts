import { publicPortal } from '@/lib/public-portal'
import { apiClient } from './api-client'

function currentCulture(): string {
  const savedLanguage = (key: string) => {
    try { return localStorage.getItem(key) } catch { return null }
  }
  if (publicPortal === 'booking') {
    return savedLanguage('ayana-booking-language') || navigator.language || 'en'
  }
  if (publicPortal === 'storefront') {
    return savedLanguage('ayana-storefront-language') || navigator.language || 'en'
  }
  return apiClient.getCulture()
}

/** Use the active interface language on direct API requests. */
export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const culture = currentCulture().split('-')[0].toLowerCase()
  const headers = new Headers(input instanceof Request ? input.headers : undefined)
  if (init?.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  headers.set('x-culture', culture)
  headers.set('Accept-Language', culture)
  return fetch(input, { ...init, headers })
}
