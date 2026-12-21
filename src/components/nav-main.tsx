import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Link, useLocation } from 'react-router-dom'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'

export function NavMain({
  label,
  items,
}: {
  label?: string
  items: {
    title: string
    url: string
    activeUrls?: string[]
    icon?: React.ReactNode
    isActive?: boolean
    badge?: number
  }[]
}) {
  const { pathname } = useLocation()
  const onSidebarNavigate = useSidebarNavigation()

  const isPathActive = (url: string) => {
    if (url === '/') {
      return pathname === '/'
    }

    return pathname === url || pathname.startsWith(`${url}/`)
  }

  const isItemActive = (item: { url: string; activeUrls?: string[] }) => {
    return [item.url, ...(item.activeUrls ?? [])].some(isPathActive)
  }

  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                render={<Link to={item.url} onClick={(event) => onSidebarNavigate(item.url, event)} />}
                tooltip={item.badge ? `${item.title} (${item.badge})` : item.title}
                isActive={isItemActive(item)}
              >
                {item.icon}
                <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                {item.badge ? <span data-sidebar-count className="ml-auto flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums group-data-[collapsible=icon]:hidden">{item.badge}</span> : null}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
