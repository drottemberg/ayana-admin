// import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from '@/providers/auth-provider'
import { AppSettingsProvider } from '@/providers/app-settings-provider'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { queryClient } from '@/lib/query-client'
import { CapgoReady } from '@/components/CapgoReady'
import { NativePushRegistration } from '@/features/notifications/NativePushRegistration'
import { listenForPartnerAppLinks } from '@/features/app/partner-app-links'

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add('native-app')
  listenForPartnerAppLinks()
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()

  const reloadKey = 'ayana-admin-chunk-reload-at'
  const lastReload = Number(sessionStorage.getItem(reloadKey))
  if (lastReload && Date.now() - lastReload < 30_000) return

  sessionStorage.setItem(reloadKey, String(Date.now()))
  window.location.reload()
})

const root = createRoot(document.getElementById('root')!)

if (window.location.hostname.startsWith('order.') || window.location.hostname.startsWith('booking.')) {
  root.render(<><CapgoReady /><App /></>)
} else {
  root.render(
    <>
      <CapgoReady />
      <QueryClientProvider client={queryClient}>
        <AppSettingsProvider>
          <AuthProvider>
            <NativePushRegistration />
            <App />
          </AuthProvider>
        </AppSettingsProvider>
        <ReactQueryDevtools initialIsOpen={false} client={queryClient} buttonPosition='bottom-left' />
      </QueryClientProvider>
    </>,
  )
}
