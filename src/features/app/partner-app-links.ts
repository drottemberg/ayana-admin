import { App } from '@capacitor/app'
import { router } from '@/routes/routes'

const partnerHosts = new Set([
  'app.ayanaone.com',
  'partner.ayana.club',
  'partner.ayanaone.com',
  'partner.ayana1.com',
])

function openPartnerLink(value: string) {
  let url: URL
  try { url = new URL(value) } catch { return }
  if (url.protocol !== 'https:' || !partnerHosts.has(url.hostname.toLowerCase())) return
  void router.navigate(`${url.pathname}${url.search}${url.hash}`)
}

export function listenForPartnerAppLinks() {
  void App.addListener('appUrlOpen', ({ url }) => openPartnerLink(url))
  void App.getLaunchUrl().then((launch) => {
    if (launch?.url) openPartnerLink(launch.url)
  })
}
