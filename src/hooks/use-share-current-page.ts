import { Share } from '@capacitor/share'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'

import { partnerOrigin } from '@/lib/public-portal'

export function useShareCurrentPage() {
  const { pathname, search, hash } = useLocation()

  return async () => {
    if (!partnerOrigin) {
      toast.error('Missing VITE_PARTNER_URL')
      return
    }
    const url = `${partnerOrigin}${pathname}${search}${hash}`
    const supported = await Share.canShare().catch(() => ({ value: false }))
    if (supported.value) {
      try { await Share.share({ url, title: document.title }) } catch { /* User closed the share sheet. */ }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied')
    } catch {
      toast.error('Could not share this page')
    }
  }
}
