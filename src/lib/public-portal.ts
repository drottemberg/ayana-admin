function portalOrigin(value?: string) {
  return value?.trim() ? new URL(value.trim()).origin : undefined
}

export const partnerOrigin = portalOrigin(import.meta.env.VITE_PARTNER_URL)
export const storefrontOrigin = portalOrigin(import.meta.env.VITE_ORDER_APP_URL)
const bookingOrigin = portalOrigin(import.meta.env.VITE_BOOKING_APP_URL)

export function resolvePublicPortal(origin: string) {
  if (origin === storefrontOrigin) return 'storefront'
  if (origin === bookingOrigin) return 'booking'
  return null
}

export const publicPortal = resolvePublicPortal(window.location.origin)
