import { Share } from '@capacitor/share'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'

const PARTNER_ORIGIN = 'https://partner.ayana.club'

export function useShareCurrentPage() {
  const { pathname, search, hash } = useLocation()

  return async () => {
    const url = `${PARTNER_ORIGIN}${pathname}${search}${hash}`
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
