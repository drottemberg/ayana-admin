import { useState } from 'react'
import type { PublicAccessChannel } from '@/lib/public-access'

export function usePublicAccessFallback() {
  const [link, setLink] = useState<{ channel: PublicAccessChannel; url: string } | null>(null)

  function openLink(channel: PublicAccessChannel, url: string) {
    setLink({ channel, url })
    window.location.assign(url)
  }

  return { link, openLink, clearLink: () => setLink(null) }
}

export function PublicAccessFallback({ link, language }: {
  link: ReturnType<typeof usePublicAccessFallback>['link']
  language: 'fr' | 'en'
}) {
  if (!link) return null
  const app = link.channel === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'
  return (
    <p role="status" className="text-center text-sm">
      {language === 'fr' ? 'Si rien ne s’ouvre, ' : 'If nothing opens, '}
      <a className="underline" href={link.url} target="_blank" rel="noopener noreferrer">
        {language === 'fr' ? 'ouvrir' : 'open'} {app} ↗
      </a>
    </p>
  )
}
