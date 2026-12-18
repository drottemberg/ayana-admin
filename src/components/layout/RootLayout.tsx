import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { AppSidebar } from '@/components/app/AppSidebar'
import { SidebarInset, SidebarProvider } from '../ui/sidebar'
import { useAppSettings } from '@/providers/use-app-settings'
import { AssistantChatWidget } from '@/features/assistant-chat/AssistantChatWidget'
import { useLocation } from 'react-router-dom'
import './ayana-one-pages.css'

export function RootLayout() {
  const { settings, setSidebarOpen } = useAppSettings()
  const location = useLocation()
  const sidebarRefreshKey = (location.state as { sidebarRefreshKey?: string } | null)?.sidebarRefreshKey

  if (location.pathname === '/orders/kitchen') {
    return (
      <main className="ayana-one-app min-h-svh w-full bg-background">
        <Suspense fallback={null}>
          <Outlet key={sidebarRefreshKey} />
        </Suspense>
      </main>
    )
  }

  return (
    <div className="flex">
      <SidebarProvider className="ayana-one-app" open={settings.sidebarOpen} onOpenChange={setSidebarOpen} style={{ '--sidebar-width': '18.75rem' } as React.CSSProperties}>
        <AppSidebar />
        <SidebarInset>
          <main>
            <Suspense fallback={null}>
              <Outlet key={sidebarRefreshKey} />
            </Suspense>
          </main>
        </SidebarInset>
        <AssistantChatWidget />
      </SidebarProvider>
    </div>
  )
}
