'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'

import logo from '@/assets/logo.png'
import ayanaPictogram from '@/assets/pictogram.png'
import { NavMain } from '@/components/nav-main'
import { NavUser } from '@/components/nav-user'
import { OrgSwitcher } from '@/components/org-switcher'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { EntityIcon } from '@/components/app/entity-icons'
import { canUseFeature } from '@/features/app/features'
import { useConnect } from '@/features/app/use-connect'
import { getBookingsRequest } from '@/features/bookings/api'
import { bookingsQueryKeys } from '@/features/bookings/query-keys'
import { getAiSupportIssuesRequest } from '@/features/ai-support-issues/api'
import { aiSupportIssueQueryKeys } from '@/features/ai-support-issues/query-keys'
import { ALL_LOCATIONS_SCOPE, readSelectedLocationScope } from '@/features/organizations/storage'
import type { Booking } from '@/types/booking'
import type { AiSupportIssue } from '@/features/ai-support-issues/types'
import type { DataTableState } from '@/components/data-table'
import { Feature } from '@/types/feature'
import { getAppMode } from '@/features/app/app-mode'
import { CustomerRole } from '@/types/membership'
import Share03Icon from '@hugeicons/core-free-icons/Share03Icon'
import AiBrain02Icon from '@hugeicons/core-free-icons/AiBrain02Icon'
import CalendarCheckIn01Icon from '@hugeicons/core-free-icons/CalendarCheckIn01Icon'
import CalendarCheckOut01Icon from '@hugeicons/core-free-icons/CalendarCheckOut01Icon'
import ComputerPhoneSyncIcon from '@hugeicons/core-free-icons/ComputerPhoneSyncIcon'
import DiscountTag02Icon from '@hugeicons/core-free-icons/DiscountTag02Icon'
import Exchange01Icon from '@hugeicons/core-free-icons/Exchange01Icon'
import GiftIcon from '@hugeicons/core-free-icons/GiftIcon'
import MailAdd02Icon from '@hugeicons/core-free-icons/MailAdd02Icon'
import MapPinpoint02Icon from '@hugeicons/core-free-icons/MapPinpoint02Icon'
import Message02Icon from '@hugeicons/core-free-icons/Message02Icon'
import PuzzleIcon from '@hugeicons/core-free-icons/PuzzleIcon'
import QrCode01Icon from '@hugeicons/core-free-icons/QrCode01Icon'
import Setting06Icon from '@hugeicons/core-free-icons/Setting06Icon'
import ShoppingBasket02Icon from '@hugeicons/core-free-icons/ShoppingBasket02Icon'
import ShoppingCart02Icon from '@hugeicons/core-free-icons/ShoppingCart02Icon'
import Store01Icon from '@hugeicons/core-free-icons/Store01Icon'
import User02Icon from '@hugeicons/core-free-icons/User02Icon'
import Wallet02Icon from '@hugeicons/core-free-icons/Wallet02Icon'
import { useShareCurrentPage } from '@/hooks/use-share-current-page'
import { Button } from '@/components/ui/button'
import './ayana-one-sidebar.css'

const Icon = ({ icon }: { icon: IconSvgElement }) => {
  return <HugeiconsIcon icon={icon} strokeWidth={2} />
}

const data = {
  home: [
    {
      title: 'Home',
      url: '/',
      icon: <Icon icon={EntityIcon.home} />,
    },
  ],
  operations: [
    {
      title: 'Planning',
      url: '/class-sessions',
      icon: <Icon icon={CalendarCheckIn01Icon} />,
      feature: Feature.CLASS_SESSIONS,
    },
    {
      title: 'Bookings',
      url: '/bookings',
      icon: <Icon icon={CalendarCheckOut01Icon} />,
      feature: Feature.BOOKINGS,
    },
    {
      title: 'Support',
      url: '/agent-support-issues',
      icon: <Icon icon={EntityIcon.issues} />,
      feature: Feature.ISSUES,
    },
  ],
  members: [
    {
      title: 'Clients',
      url: '/users',
      icon: <Icon icon={User02Icon} />,
      feature: Feature.USERS,
    },
    {
      title: 'Client contracts',
      url: '/client-contracts',
      icon: <Icon icon={EntityIcon.clientContracts} />,
      feature: Feature.CLIENT_CONTRACTS,
    },
    {
      title: 'Orders',
      url: '/orders',
      icon: <Icon icon={ShoppingCart02Icon} />,
      feature: Feature.ORDERS,
    },
    {
      title: 'Credit transactions',
      url: '/credit-transactions',
      icon: <Icon icon={Wallet02Icon} />,
      feature: Feature.CREDIT_TRANSACTIONS,
    },
  ],
  catalog: [
    {
      title: 'Classes',
      url: '/classes',
      icon: <Icon icon={EntityIcon.classes} />,
      feature: Feature.CLASSES,
    },
    {
      title: 'Pricing options',
      url: '/pricing-options',
      icon: <Icon icon={DiscountTag02Icon} />,
      feature: Feature.PRICING_OPTIONS,
    },
    {
      title: 'Products',
      url: '/products',
      icon: <Icon icon={EntityIcon.products} />,
      feature: Feature.PRODUCTS,
    },
  ],
  marketing: [
    {
      title: 'Offers',
      url: '/offers',
      icon: <Icon icon={GiftIcon} />,
      feature: Feature.PARTNERSHIPS,
    },
    {
      title: 'Campaigns',
      url: '/messages',
      icon: <Icon icon={Message02Icon} />,
      feature: Feature.MESSAGES,
    },
  ],
  revenue: [
    {
      title: 'Reports',
      url: '/reports/sales',
      icon: <Icon icon={EntityIcon.data} />,
      feature: Feature.REPORTS,
    },
    {
      title: 'Partners',
      url: '/partner-transfers',
      icon: <Icon icon={Exchange01Icon} />,
      feature: Feature.REPORTS,
    },
    {
      title: 'Coach payroll',
      url: '/coach-payroll',
      icon: <Icon icon={EntityIcon.users} />,
      feature: Feature.REPORTS,
    },
  ],
  settings: [
    {
      title: 'Locations',
      url: '/locations',
      icon: <Icon icon={MapPinpoint02Icon} />,
      feature: Feature.LOCATIONS,
    },
    {
      title: 'Staff',
      url: '/staff',
      icon: <Icon icon={EntityIcon.users} />,
      feature: Feature.USERS,
    },
    {
      title: 'Invites',
      url: '/invites',
      icon: <Icon icon={MailAdd02Icon} />,
      feature: Feature.INVITATIONS,
    },
    {
      title: 'Devices',
      url: '/devices',
      icon: <Icon icon={EntityIcon.devices} />,
      feature: Feature.DEVICES,
    },
    {
      title: 'Integrations',
      url: '/integrations',
      icon: <Icon icon={PuzzleIcon} />,
      feature: Feature.INTEGRATIONS,
    },
    {
      title: 'Settings',
      url: '/settings',
      icon: <Icon icon={EntityIcon.deviceTypes} />,
    },
    {
      title: 'Access scan logs',
      url: '/access/scans',
      icon: <Icon icon={QrCode01Icon} />,
      feature: Feature.DEVICES,
    },
    {
      title: 'Customers',
      url: '/customers',
      icon: <Icon icon={Store01Icon} />,
      feature: Feature.CUSTOMERS,
    },
    {
      title: 'Device Types',
      url: '/device-type-groups',
      activeUrls: ['/device-types'],
      icon: <Icon icon={ComputerPhoneSyncIcon} />,
      feature: Feature.DEVICE_TYPE,
    },
    {
      title: 'LLM Config',
      url: '/llm-configs',
      icon: <Icon icon={AiBrain02Icon} />,
      feature: Feature.LLM_CONFIG,
    },
    {
      title: 'System settings',
      url: '/platform-settings',
      icon: <Icon icon={Setting06Icon} />,
    },
    {
      title: 'Command logs',
      url: '/command-logs',
      icon: <Icon icon={EntityIcon.commandLogs} />,
      feature: Feature.LOGS,
    },
  ],
}

function SidebarBrand() {
  const { state } = useSidebar()
  const isCollapsed = state === 'collapsed'

  return (
    <div className="ayana-one-brand group-data-[collapsible=icon]:mx-1 group-data-[collapsible=icon]:my-2">
      <Link to="/">
        {isCollapsed ? (
          <img src={ayanaPictogram} alt="Ayana" className="h-8 w-8" />
        ) : (
          <img src={logo} alt="Ayana Feelness Club" className="h-8 w-auto" />
        )}
      </Link>
    </div>
  )
}

function SidebarCollapseTrigger({ className }: { className?: string }) {
  const { open, isMobile } = useSidebar()

  return (
    <Tooltip>
      <TooltipTrigger render={<SidebarTrigger className={cn(className)} />} />
      <TooltipContent side="right" align="center" hidden={isMobile}>
        {open ? 'Close side panel' : 'Open side panel'}
      </TooltipContent>
    </Tooltip>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { state, setOpenMobile } = useSidebar()
  const isCollapsed = state === 'collapsed'
  const { pathname } = useLocation()
  const { session } = useConnect()
  const shareCurrentPage = useShareCurrentPage()
  const hasFeature = React.useCallback((feature: Feature) => Boolean(session?.hasFeature(feature)), [session])
  const customerId = getAppMode() === 'customer' ? session?.currentOrganization?.id : undefined
  const isCoach = Boolean(customerId && session?.user.customerMemberships.some((item) => item.customerId === customerId && item.role === CustomerRole.INSTRUCTOR))
  const canViewBookingCount = hasFeature(Feature.BOOKINGS) && Boolean(session?.permissions.bookings?.view)
  const canViewIssueCount = hasFeature(Feature.ISSUES) && Boolean(session?.permissions.aiSupportIssues?.view)
  const countState = React.useMemo(() => ({
    pagination: { pageIndex: 0, pageSize: 1 },
    sorting: [],
    search: '',
    filters: {},
  }), [])
  const pendingBookings = useQuery({
    queryKey: [...bookingsQueryKeys.all, 'sidebar', 'pending-approval', customerId],
    queryFn: () => {
      const locationScope = customerId ? readSelectedLocationScope(customerId) : null
      return getBookingsRequest(countState as DataTableState<Booking>, {
        status: ['PENDING_APPROVAL'],
        ...(customerId ? { customerId: [customerId] } : {}),
        ...(locationScope && locationScope !== ALL_LOCATIONS_SCOPE ? { locationId: [locationScope] } : {}),
      })
    },
    enabled: canViewBookingCount,
    refetchInterval: 30_000,
  })
  const openIssues = useQuery({
    queryKey: [...aiSupportIssueQueryKeys.all, 'sidebar', 'open', customerId],
    queryFn: () => getAiSupportIssuesRequest(countState as DataTableState<AiSupportIssue>, { status: 'OPEN' }),
    enabled: canViewIssueCount,
    refetchInterval: 30_000,
  })
  const operationsItems = React.useMemo(() => data.operations.filter((item) => canUseFeature(item, hasFeature)).map((item) => ({
    ...item,
    badge: item.url === '/bookings' ? pendingBookings.data?.count : item.url === '/agent-support-issues' ? openIssues.data?.count : undefined,
  })), [hasFeature, pendingBookings.data?.count, openIssues.data?.count])
  const memberItems = React.useMemo(() => data.members.filter((item) => canUseFeature(item, hasFeature)), [hasFeature])
  const catalogItems = React.useMemo(() => data.catalog.filter((item) => canUseFeature(item, hasFeature)), [hasFeature])
  const marketingItems = React.useMemo(() => data.marketing.filter((item) => canUseFeature(item, hasFeature)), [hasFeature])
  const revenueItems = React.useMemo(() => isCoach ? [{ title: 'Coach payroll', url: '/coach-payroll/me', icon: <Icon icon={EntityIcon.users} /> }] : data.revenue.filter((item) => canUseFeature(item, hasFeature)), [hasFeature, isCoach])
  const settingsItems = React.useMemo(
    () => [...data.settings, ...(isCoach ? [{ title: 'Coach profile', url: '/coach-profile', icon: <Icon icon={User02Icon} /> }] : [])].filter((item) =>
      canUseFeature(item, hasFeature)
      && (item.title !== 'Access scan logs' || Boolean(session?.permissions.devices?.view))
      && (item.title !== 'Integrations' || getAppMode() === 'customer')
      && (item.title !== 'System settings' || getAppMode() === 'admin')
      && (item.title !== 'Settings' || (getAppMode() === 'customer' && Boolean(session?.permissions.organization?.editSelf))),
    ),
    [hasFeature, isCoach, session?.permissions.organization?.editSelf, session?.permissions.devices?.view],
  )
  return (
    <Sidebar collapsible="icon" {...props} className={cn('ayana-one-sidebar', props.className)}>
      <SidebarHeader>
        {isCollapsed ? (
          <>
            <div className="relative flex h-10 items-center justify-center">
              <div className="transition-opacity duration-150 group-hover:pointer-events-none group-hover:opacity-0">
                <img src={ayanaPictogram} alt="Ayana" className="h-8 w-8" />
              </div>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100">
                <SidebarCollapseTrigger />
              </div>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" className="mx-auto" aria-label="Share this page" onClick={() => void shareCurrentPage()}>
              <Icon icon={Share03Icon} />
            </Button>
          </>
        ) : (
          <div className="ayana-one-brand-row">
            <SidebarBrand />
            <div className="ayana-one-header-actions">
              <Button type="button" variant="ghost" size="icon-sm" className="ayana-one-share" aria-label="Share this page" onClick={() => { setOpenMobile(false); void shareCurrentPage() }}>
                <Icon icon={Share03Icon} />
              </Button>
              <SidebarCollapseTrigger className="ayana-one-collapse-trigger" />
            </div>
          </div>
        )}
        <OrgSwitcher />
      </SidebarHeader>
      <SidebarContent>
        {hasFeature(Feature.ORDERS) ? (
          <SidebarMenu className="ayana-one-order-menu">
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link to="/orders/kitchen" onClick={() => setOpenMobile(false)} />}
                isActive={pathname === '/orders/kitchen'}
                tooltip="Order Dashboard"
                className="ayana-one-order-button"
              >
                <Icon icon={ShoppingBasket02Icon} />
                <span className="group-data-[collapsible=icon]:hidden">Order Dashboard</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : null}
        <NavMain items={data.home} />
        {operationsItems.length ? <NavMain label="Operations" items={operationsItems} /> : null}
        {memberItems.length ? <NavMain label="Members" items={memberItems} /> : null}
        {catalogItems.length ? <NavMain label="Catalog" items={catalogItems} /> : null}
        {marketingItems.length ? <NavMain label="Marketing" items={marketingItems} /> : null}
        {revenueItems.length ? <NavMain label="Finance" items={revenueItems} /> : null}
        {settingsItems.length ? (
          <>
            <SidebarSeparator />
            <NavMain label="Settings" items={settingsItems} />
          </>
        ) : null}
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
