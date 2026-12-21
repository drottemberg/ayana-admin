'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DropdownActionsMenu, type DropdownActionItem } from '@/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { appQueryKeys } from '@/features/app/query-keys'
import { useConnect } from '@/features/app/use-connect'
import { getAppMode } from '@/features/app/app-mode'
import { getAllLocationsForCustomerRequest } from '@/features/locations/api'
import { locationsQueryKeys } from '@/features/locations/query-keys'
import {
  ALL_LOCATIONS_SCOPE,
  clearSelectedLocationScope,
  readSelectedLocationScope,
  saveSelectedLocationScope,
  saveSelectedOrgId,
} from '@/features/organizations/storage'
import type { OrganizationEntity } from '@/lib/entities/organization.entity'
import { HugeiconsIcon } from '@hugeicons/react'
import Building01Icon from '@hugeicons/core-free-icons/Building01Icon'
import Store01Icon from '@hugeicons/core-free-icons/Store01Icon'
import UnfoldMoreIcon from '@hugeicons/core-free-icons/UnfoldMoreIcon'
import { getInitials } from '@/utils/string-utils'

function getOrgIcon(organization: OrganizationEntity | null) {
  return organization?.isStore ? Store01Icon : Building01Icon
}

function getOrgInitials(name: string): string {
  const initials = getInitials(name)

  return initials || 'O'
}

export function OrgSwitcher() {
  const { isMobile, state, setOpenMobile } = useSidebar()
  const isCollapsed = state === 'collapsed'
  const queryClient = useQueryClient()
  const { session, isLoading } = useConnect()
  const activeOrganization = session?.currentOrganization ?? null
  const organizations = session?.organizations ?? []
  const customerId = getAppMode() === 'customer' && activeOrganization?.isCustomer ? activeOrganization.id : ''
  const membership = session?.user.customerMemberships.find((item) => item.customerId === customerId)
  const locationScope = membership?.locationScope ?? membership?.storeScope ?? 'ALL'
  const canSelectAllLocations = locationScope === 'ALL'
  const locationsQuery = useQuery({
    queryKey: locationsQueryKeys.customer(customerId),
    queryFn: () => getAllLocationsForCustomerRequest(customerId),
    enabled: Boolean(customerId && membership),
  })
  // The API also scopes this list, but keep the switcher constrained by the
  // membership itself so a stale or overly broad response cannot expose other locations.
  const allowedLocationIds = React.useMemo(
    () => new Set((membership?.locations ?? []).map(({ locationId }) => locationId)),
    [membership?.locations],
  )
  const locations = React.useMemo(() => {
    const fetchedLocations = locationsQuery.data ?? []
    if (locationScope === 'ALL') return fetchedLocations
    if (locationScope !== 'SPECIFIC') return []
    return fetchedLocations.filter((location) => allowedLocationIds.has(location.id))
  }, [allowedLocationIds, locationScope, locationsQuery.data])
  const scopeOptions = React.useMemo(() => [
    ...(canSelectAllLocations ? [{ value: ALL_LOCATIONS_SCOPE, label: 'All locations' }] : []),
    ...locations.map((location) => ({ value: location.id, label: location.name || location.id })),
  ], [canSelectAllLocations, locations])
  const [selectionOverride, setSelectionOverride] = React.useState<{ customerId: string; value: string } | null>(null)
  const savedScope = customerId ? readSelectedLocationScope(customerId) : null
  const savedScopeIsValid = savedScope === ALL_LOCATIONS_SCOPE
    ? canSelectAllLocations
    : Boolean(savedScope && locations.some((location) => location.id === savedScope))
  const defaultScope = canSelectAllLocations ? ALL_LOCATIONS_SCOPE : locations[0]?.id ?? ''
  const selectedScope = selectionOverride?.customerId === customerId
    ? selectionOverride.value
    : savedScopeIsValid
      ? savedScope!
      : defaultScope
  const selectedScopeLabel = scopeOptions.find((option) => option.value === selectedScope)?.label

  React.useEffect(() => {
    if (!customerId || !membership || !locationsQuery.isSuccess) return

    const validSavedScope = savedScope === ALL_LOCATIONS_SCOPE
      ? canSelectAllLocations
      : Boolean(savedScope && locations.some((location) => location.id === savedScope))
    const nextScope = validSavedScope ? savedScope! : defaultScope
    if (nextScope) {
      if (savedScope !== nextScope) {
        saveSelectedLocationScope(customerId, nextScope)
        setSelectionOverride({ customerId, value: nextScope })
        // A restored location can change the x-org-id used by every subsequent request.
        if (nextScope !== ALL_LOCATIONS_SCOPE || (savedScope && savedScope !== ALL_LOCATIONS_SCOPE)) {
          void queryClient.invalidateQueries()
        }
      }
    } else if (savedScope) {
      clearSelectedLocationScope(customerId)
      setSelectionOverride(null)
      void queryClient.invalidateQueries()
    }
  }, [
    canSelectAllLocations,
    customerId,
    defaultScope,
    locations,
    locationsQuery.isSuccess,
    membership,
    queryClient,
    savedScope,
  ])

  const handleSelectOrganization = React.useCallback(
    async (organizationId: string) => {
      if (!organizationId || organizationId === session?.orgId) return

      saveSelectedOrgId(organizationId)
      await queryClient.invalidateQueries()
      await queryClient.invalidateQueries({ queryKey: appQueryKeys.connect })
    },
    [queryClient, session?.orgId],
  )

  const handleSelectLocationScope = React.useCallback((value: string | null) => {
    if (!customerId || !value || value === selectedScope) return
    saveSelectedLocationScope(customerId, value)
    setSelectionOverride({ customerId, value })
    void queryClient.invalidateQueries()
    if (isMobile) setOpenMobile(false)
  }, [customerId, isMobile, queryClient, selectedScope, setOpenMobile])

  if (isLoading) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" disabled>
            <Skeleton className="size-8 rounded-lg" />
            <div className="grid flex-1 gap-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  if (!activeOrganization || organizations.length === 0) {
    return null
  }

  const items: DropdownActionItem[] = [{ type: 'label', label: 'Customer' }]
  organizations.forEach((organization, index) => {
    const isCurrent = organization.id === activeOrganization.id
    const label = `${organization.name || `Organization ${index + 1}`} - ${organization.typeLabel}`

    if (isCurrent) {
      items.push({
        type: 'checkbox',
        label,
        checked: true,
        disabled: true,
        icon: getOrgIcon(organization),
      })
    } else {
      items.push({
        label,
        icon: getOrgIcon(organization),
        onClick: () => void handleSelectOrganization(organization.id),
      })
    }

    if (isCurrent && customerId && membership) {
      items.push({ type: 'label', label: 'Location scope', className: 'pl-7' })
      if (locationsQuery.isLoading) {
        items.push({ type: 'action', label: 'Loading locations…', disabled: true, className: 'pl-7' })
      } else {
        scopeOptions.forEach((option) => {
          items.push({
            type: 'checkbox',
            label: option.label,
            checked: selectedScope === option.value,
            disabled: selectedScope === option.value,
            icon: Store01Icon,
            className: 'pl-7',
            onCheckedChange: () => handleSelectLocationScope(option.value),
          })
        })
      }
    }
  })

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownActionsMenu
            items={items}
            triggerRender={
              <SidebarMenuButton
                size="lg"
                className="px-0 data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
              />
            }
            contentClassName="min-w-64 rounded-lg"
            align="start"
            side={isMobile ? 'bottom' : 'right'}
            sideOffset={4}
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">
              {activeOrganization.name ? (
                getOrgInitials(activeOrganization.name)
              ) : (
                <HugeiconsIcon icon={getOrgIcon(activeOrganization)} strokeWidth={2} />
              )}
            </div>
            {isCollapsed ? null : (
              <>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{activeOrganization.name || 'Organization'}</span>
                  <span className="truncate text-xs">{customerId && membership ? selectedScopeLabel ?? 'Location scope' : activeOrganization.subtitle}</span>
                </div>
                <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} className="ml-auto" />
              </>
            )}
          </DropdownActionsMenu>
        </SidebarMenuItem>
      </SidebarMenu>

    </>
  )
}
