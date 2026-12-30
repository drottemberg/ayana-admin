import { CustomerEmailSettingsModule } from '@/features/customers/components/CustomerEmailSettingsModule'
import { emailSettingsText } from '@/features/customers/email-settings-i18n'
import { ticketCodeColumn, ticketPath } from '@/features/ai-support-issues/columns'
import { useMemo, useState } from 'react'
import PencilEdit02Icon from '@hugeicons/core-free-icons/PencilEdit02Icon'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import {
  DetailPageLayout,
  DetailSidePanel,
  EmptyRelatedEntityModule,
  RELATED_ENTITY_MODULE_PAGE_SIZE,
  RelatedEntityModule,
  type DetailPanelSection,
} from '@/components/app/detail-page-layout'
import { EntityIcon } from '@/components/app/entity-icons'
import type { DataTableState } from '@/components/data-table'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge } from '@/components/ui/badge'
import { NO_VALUE_STR } from '@/constants'
import { getCustomerRequest } from '@/features/customers/api'
import { CustomerService } from '@/features/customers/customer-service'
import { customersQueryKeys } from '@/features/customers/query-keys'
import { accessDevicesListConfig, getAccessDeviceOrganization, getAccessDevicesRequest, type AccessDevice } from '@/features/devices/access-device-api'
import { accessDeviceColumns } from '@/features/devices/access-device-columns'
import { AccessDeviceDrawer } from '@/features/devices/AccessDeviceDrawer'
import { devicesQueryKeys } from '@/features/devices/query-keys'
import { getAiSupportIssuesRequest } from '@/features/ai-support-issues/api'
import { aiSupportIssueQueryKeys } from '@/features/ai-support-issues/query-keys'
import type { AiSupportIssue } from '@/features/ai-support-issues/types'
import { OrganizationStatusBadge } from '@/features/organizations/OrganizationStatusBadge'
import { getProductsRequest, productsListConfig } from '@/features/products/api'
import { getProductColumns } from '@/features/products/product-columns'
import { ProductManagementService } from '@/features/products/product-management-service'
import { ProductScopeDrawer } from '@/features/products/ProductScopeDrawer'
import { ProductEditDrawer } from '@/features/products/ProductEditDrawer'
import { productsQueryKeys } from '@/features/products/query-keys'
import { getLocationsRequest, locationsListConfig } from '@/features/locations/api'
import { locationColumns } from '@/features/locations/location-columns'
import { LocationService } from '@/features/locations/location-service'
import { locationsQueryKeys } from '@/features/locations/query-keys'
import { getUsersRequest, usersListConfig } from '@/features/users/api'
import { getUserListColumns } from '@/features/users/user-columns'
import { UserService } from '@/features/users/user-service'
import { usersQueryKeys } from '@/features/users/query-keys'
import { getPricingOptionsRequest } from '@/features/pricing-options/api'
import { pricingOptionsQueryKeys } from '@/features/pricing-options/query-keys'
import { getPricingOptionColumns } from '@/features/pricing-options/pricing-option-columns'
import { PricingOptionService } from '@/features/pricing-options/pricing-option-service'
import { CreatePricingOptionDialog } from '@/features/pricing-options/CreatePricingOptionDialog'
import { classSessionsListConfig, classTypesListConfig, getClassTypesRequest, getClassSessionsRequest } from '@/features/classes/api'
import { ClassSessionListCard, getClassSessionColumns } from '@/features/classes/class-session-columns'
import { getClassTypeColumns } from '@/features/classes/class-type-columns'
import { ClassTypeService } from '@/features/classes/class-type-service'
import { ClassTypeEditDrawer } from '@/features/classes/ClassTypeEditDrawer'
import { ClassSessionEditDrawer } from '@/features/classes/ClassSessionEditDrawer'
import { CreateClassTypeDrawer } from '@/features/classes/CreateClassTypeDrawer'
import { classTypesQueryKeys } from '@/features/classes/query-keys'
import { classSessionsQueryKeys } from '@/features/classes/query-keys'
import { useConnect } from '@/features/app/use-connect'
import { Drawer, DrawerId } from '@/providers/drawer'
import { batchListRequest } from '@/lib/batch-api'
import {
  createTableBatchCacheEntry,
  toBatchRequestDto,
  writeBatchEntriesToQueryCache,
  type BatchCacheEntry,
} from '@/lib/batch-query-cache'
import { useDetailQuery } from '@/lib/query-hooks'
import type { Customer } from '@/types/customer'
import type { Location } from '@/types/location'
import type { Product } from '@/types/product'
import type { PricingOption } from '@/types/pricing-option'
import type { ClassType } from '@/types/class-type'
import type { ClassSession } from '@/types/class-type'
import type { User } from '@/types/user'
import { TimezoneUtils } from '@/utils'
import { formatDateTime } from '@/utils/date-utils'
import { formatPhoneNumber } from '@/lib/phone'
import { getClientContractsRequest } from '@/features/client-contracts/api'
import { CoachProfileDrawer } from '@/features/coaches/CoachProfileDrawer'
import { coachColumns } from '@/features/coaches/coach-columns'
import { coachesQueryKeys } from '@/features/coaches/query-keys'
import { getCoachProfileRequest, getCoachProfilesRequest } from '@/features/coaches/api'
import type { CoachProfile } from '@/features/coaches/types'
import { ApiError } from '@/lib/api-client'
import { getClientContractColumns } from '@/features/client-contracts/client-contract-columns'
import { ClientContractService } from '@/features/client-contracts/client-contract-service'
import { clientContractsQueryKeys } from '@/features/client-contracts/query-keys'
import type { ClientContract } from '@/types/client-contract'
import { getOrdersRequest } from '@/features/orders/api'
import { getOrderColumns } from '@/features/orders/order-columns'
import { OrderService } from '@/features/orders/order-service'
import { ordersQueryKeys } from '@/features/orders/query-keys'
import type { Order } from '@/types/order'
import {
  customerLocationPolicyColumns,
  customerMessagingConfigColumns,
  customerPromptProfileColumns,
} from '@/features/customers/customer-settings-columns'
import {
  customerSettingsQueryKeys,
  loadCustomerLocationPolicies,
  loadCustomerMessagingConfigRow,
  loadCustomerPromptProfileRow,
  type CustomerLocationPolicyRow,
  type CustomerMessagingConfigRow,
  type CustomerPromptProfileRow,
  type CustomerSettingKind,
} from '@/features/customers/customer-settings-api'
import { CustomerSettingsEditDrawer } from '@/features/customers/CustomerSettingsEditDrawer'
import { CustomerIntegrationsModule } from '@/features/integrations/CustomerIntegrationsModule'

const MODULE_ANCHOR_PREFIX = 'module'
const CUSTOMER_BATCH_QUERY_KEY = 'customer-detail-batch'

const aiSupportIssueColumns: ColumnDef<AiSupportIssue>[] = [
  ticketCodeColumn,
  {
    accessorKey: 'createdAt',
    header: 'Created',
    cell: ({ row }) => formatDateTime(row.original.createdAt, NO_VALUE_STR),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant="outline">{row.original.status.replaceAll('_', ' ')}</Badge>,
  },
  {
    accessorKey: 'type',
    header: 'Type',
    cell: ({ row }) => row.original.type.replaceAll('_', ' '),
  },
  {
    accessorKey: 'summary',
    header: 'Summary',
    cell: ({ row }) => <span className="block max-w-80 whitespace-normal break-words line-clamp-2">{row.original.summary}</span>,
  },
  {
    accessorKey: 'channel',
    header: 'Channel',
    cell: ({ row }) => row.original.channel ?? NO_VALUE_STR,
  },
]

function getCustomerDetailSections(customer?: Customer, canEdit = false): DetailPanelSection[] {
  return [
    {
      title: 'Details',
      actions:
        customer && canEdit ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Edit customer details"
            onClick={() => CustomerService.showEditDrawer(customer)}
          >
            <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} className="size-4" />
          </Button>
        ) : null,
      fields: [
        {
          label: 'Status',
          value: customer ? (
            <OrganizationStatusBadge
              status={customer.status}
              isDeleted={customer.isDeleted}
              isArchived={customer.isArchived}
            />
          ) : (
            NO_VALUE_STR
          ),
        },
        { label: 'ID', value: customer?.id ?? NO_VALUE_STR },
        { label: 'Contact name', value: customer?.contactName ?? NO_VALUE_STR },
        { label: 'Contact email', value: customer?.contactEmail ?? NO_VALUE_STR },
        { label: 'Contact phone', value: formatPhoneNumber(customer?.contactPhone) || NO_VALUE_STR },
        { label: 'Account email', value: customer?.email ?? NO_VALUE_STR },
        { label: 'Phone', value: formatPhoneNumber(customer?.phone) || NO_VALUE_STR },
        { label: 'Timezone', value: TimezoneUtils.getTimezoneLabel(customer?.timezone) || NO_VALUE_STR },
        {
          label: 'Created at',
          value: customer?.createdAt ? formatDateTime(customer.createdAt, NO_VALUE_STR) : NO_VALUE_STR,
        },
      ],
    },
  ]
}

function makeViewAllTo(path: string, customer: Customer) {
  const params = new URLSearchParams({ 'f.customerId': customer.id })
  return `${path}?${params.toString()}`
}

function makePricingOptionsViewAllTo(customer: Customer) {
  return `/pricing-options?${new URLSearchParams({ filterCustomerId: customer.id }).toString()}`
}

function getBatchListTotal(data: Record<string, unknown> | undefined, key: string) {
  const result = data?.[key]

  if (!result || typeof result !== 'object') return undefined

  const total = (result as { total?: unknown }).total
  return typeof total === 'number' ? total : undefined
}

function CustomerModulesLoading({ modules }: { modules: { key: string; label: string }[] }) {
  return (
    <>
      {modules.map((module) => (
        <EmptyRelatedEntityModule
          key={module.key}
          id={`${MODULE_ANCHOR_PREFIX}-${module.key}`}
          title={module.label}
          description="Loading..."
        />
      ))}
    </>
  )
}

function CustomerModulesError({ modules }: { modules: { key: string; label: string }[] }) {
  return (
    <>
      {modules.map((module) => (
        <EmptyRelatedEntityModule
          key={module.key}
          id={`${MODULE_ANCHOR_PREFIX}-${module.key}`}
          title={module.label}
          description="Failed to load."
        />
      ))}
    </>
  )
}

function CustomerModuleError({ module }: { module: { key: string; label: string } }) {
  return (
    <EmptyRelatedEntityModule
      id={`${MODULE_ANCHOR_PREFIX}-${module.key}`}
      title={module.label}
      description="Failed to load."
    />
  )
}

export default function CustomerPage() {
  const { customerId = '' } = useParams()
  const navigate = useNavigate()
  const [isCreatePricingOptionOpen, setIsCreatePricingOptionOpen] = useState(false)
  const [editingPricingOption, setEditingPricingOption] = useState<PricingOption | null>(null)
  const [editingClassType, setEditingClassType] = useState<ClassType | null>(null)
  const [editingClassSession, setEditingClassSession] = useState<ClassSession | null>(null)
  const [isCreateClassDrawerOpen, setIsCreateClassDrawerOpen] = useState(false)
  const [isCoachDrawerOpen, setIsCoachDrawerOpen] = useState(false)
  const [isCreateDeviceOpen, setIsCreateDeviceOpen] = useState(false)
  const [editingDevice, setEditingDevice] = useState<AccessDevice | null>(null)
  const [editingCoachProfile, setEditingCoachProfile] = useState<CoachProfile | null>(null)
  const [coachUserToCreate, setCoachUserToCreate] = useState<{ id: string; name: string } | null>(null)
  const [editingProductScope, setEditingProductScope] = useState<Product | null>(null)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [editingCustomerSetting, setEditingCustomerSetting] = useState<{
    kind: CustomerSettingKind
    location?: CustomerLocationPolicyRow
  } | null>(null)
  const { session } = useConnect()
  const queryClient = useQueryClient()
  const permissions = session?.permissions.customers
  const canEditUserPermissions = session?.permissions.users?.edit
  const canManageCustomer = CustomerService.canManage(permissions)
  const coachPermissions = session?.permissions.coaches
  const canViewCoaches = Boolean(coachPermissions?.view)
  const canViewAiSupportIssues = Boolean(session?.permissions.aiSupportIssues?.view)
  const openCoachProfileForUser = async (user: User) => {
    try {
      const profile = await getCoachProfileRequest(customerId, String(user.id))
      setEditingCoachProfile(profile)
      setCoachUserToCreate(null)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) {
        toast.error(error instanceof Error ? error.message : 'Could not load the coach profile.')
        return
      }
      setEditingCoachProfile(null)
      setCoachUserToCreate({ id: String(user.id), name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Instructor' })
    }
    setIsCoachDrawerOpen(true)
  }
  const canShowUsers = canManageCustomer
  const canEditCustomer = !permissions || permissions.edit
  const customerUsersHiddenFilters = useMemo(() => ({ organizationId: customerId }), [customerId])
  const batchEntries = useMemo<BatchCacheEntry[]>(() => {
    if (!customerId) return []

    const entries: BatchCacheEntry[] = [
      createTableBatchCacheEntry<Location>({
        key: 'locations',
        queryKey: [...locationsQueryKeys.customer(customerId), 'module'],
        tableKey: 'customers.detail.modules.locations',
        pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
        url: locationsListConfig.url,
        payload: (tableState) => locationsListConfig.toPayload(tableState, { customerId }),
        map: locationsListConfig.toResult,
      }),
      ...(canManageCustomer
        ? [
            createTableBatchCacheEntry<ClassType>({
              key: 'classes',
              queryKey: [...classTypesQueryKeys.customer(customerId), 'module'],
              tableKey: 'customers.detail.modules.classes',
              pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
              url: classTypesListConfig.url,
              payload: (tableState) => classTypesListConfig.toPayload(tableState, { customerId }),
              map: classTypesListConfig.toResult,
            }),
            createTableBatchCacheEntry<ClassSession>({
              key: 'class-sessions',
              queryKey: [...classSessionsQueryKeys.all, 'customer-module', customerId],
              tableKey: 'customers.detail.modules.class-sessions',
              pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
              url: classSessionsListConfig.url,
              payload: (tableState) => classSessionsListConfig.toPayload(tableState, { customerId }),
              map: classSessionsListConfig.toResult,
            }),
          ]
        : []),
      ...(canShowUsers
        ? [
            createTableBatchCacheEntry<User>({
              key: 'users',
              queryKey: [...usersQueryKeys.organization(customerId), 'module'],
              tableKey: 'customers.detail.modules.users',
              pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
              url: usersListConfig.url,
              payload: (tableState) => usersListConfig.toPayload(tableState, customerUsersHiddenFilters),
              map: usersListConfig.toResult,
            }),
          ]
        : []),
      createTableBatchCacheEntry<Product>({
        key: 'products',
        queryKey: [...productsQueryKeys.all, 'customer-module', customerId],
        tableKey: 'customers.detail.modules.products',
        pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
        url: productsListConfig.url,
        payload: (tableState) => productsListConfig.toPayload(tableState, { customerId }),
        map: productsListConfig.toResult,
      }),
      createTableBatchCacheEntry<AccessDevice>({
        key: 'devices',
        queryKey: [...devicesQueryKeys.all, 'customer-module', customerId],
        tableKey: 'customers.detail.modules.devices',
        pageSize: RELATED_ENTITY_MODULE_PAGE_SIZE,
        url: accessDevicesListConfig.url,
        payload: (tableState) => accessDevicesListConfig.toPayload(tableState, { customerId }),
        map: accessDevicesListConfig.toResult,
      }),
    ]

    return entries
  }, [canManageCustomer, canShowUsers, customerId, customerUsersHiddenFilters])
  const detailQuery = useDetailQuery({
    queryKey: customersQueryKeys.detail(customerId),
    queryFn: () => getCustomerRequest(customerId),
    enabled: Boolean(customerId),
  })
  const customer = detailQuery.data
  const customerBatchQuery = useQuery({
    queryKey: [CUSTOMER_BATCH_QUERY_KEY, customerId, canManageCustomer, canShowUsers],
    queryFn: async () => {
      const data = await batchListRequest(toBatchRequestDto(batchEntries))
      const failedKeys = writeBatchEntriesToQueryCache({ data, entries: batchEntries, queryClient })

      return { data, failedKeys }
    },
    enabled: Boolean(customerId) && Boolean(session) && Boolean(customer),
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const isLoadingCustomer = detailQuery.isLoading
  const areModulesLoading =
    !session || customerBatchQuery.isFetching || (!customerBatchQuery.isSuccess && !customerBatchQuery.isError)
  const areModulesErrored = Boolean(session) && customerBatchQuery.isError
  const failedModuleKeys = new Set(customerBatchQuery.data?.failedKeys ?? [])
  const batchData = customerBatchQuery.data?.data
  const isError = detailQuery.isError

  const detailModules = useMemo(
    () => [
      { key: 'locations', label: 'Locations' },
      ...(canShowUsers ? [{ key: 'users', label: 'Users' }] : []),
      ...(canManageCustomer ? [{ key: 'pricing-options', label: 'Pricing options' }] : []),
      ...(canManageCustomer ? [{ key: 'email-settings', label: emailSettingsText('Email sending') }] : []),
      ...(canManageCustomer ? [{ key: 'messaging-config', label: 'Messaging configuration' }] : []),
      ...(canManageCustomer ? [{ key: 'integrations', label: 'Integrations' }] : []),
      ...(canManageCustomer ? [{ key: 'location-policies', label: 'Location policies' }] : []),
      ...(canManageCustomer ? [{ key: 'customer-prompt-profile', label: 'Customer prompt profile' }] : []),
      ...(canManageCustomer ? [{ key: 'classes', label: 'Classes' }] : []),
      ...(canViewCoaches ? [{ key: 'coaches', label: 'Coaches' }] : []),
      ...(canManageCustomer ? [{ key: 'class-sessions', label: 'Class sessions' }] : []),
      ...(canManageCustomer ? [{ key: 'client-contracts', label: 'Client contracts' }, { key: 'orders', label: 'Orders' }] : []),
      { key: 'products', label: 'Products' },
      { key: 'devices', label: 'Devices' },
      ...(canViewAiSupportIssues ? [{ key: 'issues', label: 'AI support issues' }] : []),
    ],
    [canManageCustomer, canShowUsers, canViewAiSupportIssues, canViewCoaches],
  )

  if (isLoadingCustomer) {
    return (
      <>
        <PageHeader title="Customer name" subtitle="Loading..." backTo="/customers" />
        <DetailPageLayout aside={<DetailSidePanel sections={getCustomerDetailSections()} isLoading />}>
          <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading customer...
          </div>
        </DetailPageLayout>
      </>
    )
  }

  if (isError || !customer) {
    return (
      <>
        <PageHeader title="Customer not found" subtitle={customerId} backTo="/customers" />
        <section className="p-4 md:p-6">
          <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
            Failed to load this customer.
          </div>
        </section>
      </>
    )
  }

  const headerActions = CustomerService.getDetailHeaderActions(customer, permissions)
  const getInitialTotal = (key: string, fallback?: number) => getBatchListTotal(batchData, key) ?? fallback ?? 0

  return (
    <>
      <DetailPageLayout
        header={{
          title: customer.name,
          subtitle: customer.contactEmail ?? undefined,
          backTo: '/customers',
          primaryAction: canManageCustomer
            ? { children: 'Message contacts', onClick: () => navigate(`/messages?customerId=${encodeURIComponent(customer.id)}`) }
            : headerActions.primaryAction,
          secondaryAction: headerActions.secondaryAction,
          options: headerActions.options,
        }}
        modules={detailModules}
        aside={<DetailSidePanel sections={getCustomerDetailSections(customer, canEditCustomer)} />}
      >
        {areModulesLoading ? <CustomerModulesLoading modules={detailModules} /> : null}
        {areModulesErrored ? <CustomerModulesError modules={detailModules} /> : null}
        {!areModulesLoading && !areModulesErrored ? (
          <>
            {failedModuleKeys.has('locations') ? (
              <CustomerModuleError module={{ key: 'locations', label: 'Locations' }} />
            ) : (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-locations`}
                title="Locations"
                icon={EntityIcon.locations}
                initialTotal={getInitialTotal('locations', customer.locations)}
                viewAllTo={makeViewAllTo('/locations', customer)}
                action={
                  canManageCustomer
                    ? {
                        label: 'Add location', iconOnly: true,
                        onClick: () => Drawer.show(DrawerId.CreateLocation, { customerId: customer.id }),
                      }
                    : undefined
                }
                queryKey={[...locationsQueryKeys.customer(customer.id), 'module']}
                loadData={(state: DataTableState<Location>) => getLocationsRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.locations"
                columns={locationColumns}
                getRowCommands={(location) =>
                  LocationService.getRowActions(location, {
                    edit: Boolean(permissions?.edit),
                    manageStatus: Boolean(permissions?.edit),
                    delete: Boolean(permissions?.delete),
                  })
                }
                loadingMessage="Loading locations..."
                emptyMessage="No locations found."
                refetchOnMount={false}
              />
            )}
            {canShowUsers ? (
              failedModuleKeys.has('users') ? (
                <CustomerModuleError module={{ key: 'users', label: 'Users' }} />
              ) : (
                <RelatedEntityModule
                  id={`${MODULE_ANCHOR_PREFIX}-users`}
                  title="Users"
                  icon={EntityIcon.users}
                  initialTotal={getInitialTotal('users', customer.users)}
                  viewAllTo={makeViewAllTo('/users', customer)}
                  action={
                    canManageCustomer ? CustomerService.getModuleAction(customer, 'users', permissions) : undefined
                  }
                  queryKey={[...usersQueryKeys.organization(customer.id), 'module']}
                  loadData={(state: DataTableState<User>) => getUsersRequest(state, { organizationId: customer.id })}
                  tableKey="customers.detail.modules.users"
                  columns={getUserListColumns({
                    usage: 'customer-details',
                    customerId: customer.id,
                    canEditPermissions: canEditUserPermissions,
                  })}
                  getRowCommands={(user) => [
                    ...UserService.getActions(user, session?.permissions.users),
                    ...(coachPermissions?.edit && user.customerMemberships?.some((membership) => membership.customerId === customer.id && membership.role === 'INSTRUCTOR')
                      ? [{ label: 'Edit coach profile', onClick: () => { void openCoachProfileForUser(user) } }]
                      : []),
                  ]}
                  loadingMessage="Loading users..."
                  emptyMessage="No users found."
                  refetchOnMount={false}
                />
              )
            ) : null}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-pricing-options`}
                title="Pricing options"
                icon={EntityIcon.pricingOptions}
                viewAllTo={makePricingOptionsViewAllTo(customer)}
                action={{ label: 'Add pricing option', iconOnly: true, onClick: () => setIsCreatePricingOptionOpen(true) }}
                queryKey={pricingOptionsQueryKeys.customer(customer.id)}
                loadData={(state: DataTableState<PricingOption>) => getPricingOptionsRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.pricing-options"
                columns={getPricingOptionColumns()}
                getRowCommands={(option) => PricingOptionService.getRowActions(option, {
                  canEdit: Boolean(session?.permissions.customers?.edit),
                  canDelete: Boolean(session?.permissions.customers?.delete),
                  onEdit: (selectedOption) => {
                    setEditingPricingOption(selectedOption)
                    setIsCreatePricingOptionOpen(true)
                  },
                })}
                emptyMessage="No pricing options found."
                loadingMessage="Loading pricing options..."
                refetchOnMount={false}
              />
            ) : null}
            {canManageCustomer && <CustomerEmailSettingsModule customerId={customer.id} />}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-messaging-config`}
                title="Messaging configuration"
                icon={EntityIcon.mediaCampaigns}
                action={{ label: 'Edit configuration', onClick: () => setEditingCustomerSetting({ kind: 'messaging-config' }) }}
                queryKey={[...customerSettingsQueryKeys.customer(customer.id), 'messaging-config']}
                loadData={(state: DataTableState<CustomerMessagingConfigRow>) => loadCustomerMessagingConfigRow(customer.id, state)}
                tableKey="customers.detail.modules.messaging-config"
                columns={customerMessagingConfigColumns}
                getRowCommands={() => [{ label: 'Edit', onClick: () => setEditingCustomerSetting({ kind: 'messaging-config' }) }]}
                loadingMessage="Loading messaging configuration..."
                emptyMessage="No messaging configuration found."
                refetchOnMount="always"
              />
            ) : null}
            {canManageCustomer ? <CustomerIntegrationsModule customerId={customer.id} canCreate={Boolean(session?.permissions.integrations?.create)} canEdit={Boolean(session?.permissions.integrations?.edit)} canDelete={Boolean(session?.permissions.integrations?.delete)} /> : null}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-location-policies`}
                title="Location policies"
                icon={EntityIcon.locations}
                queryKey={[...customerSettingsQueryKeys.customer(customer.id), 'location-policies']}
                loadData={(state: DataTableState<CustomerLocationPolicyRow>) => loadCustomerLocationPolicies(customer.id, state)}
                tableKey="customers.detail.modules.location-policies"
                columns={customerLocationPolicyColumns}
                getRowCommands={(location) => [{
                  label: 'Edit policy',
                  onClick: () => setEditingCustomerSetting({ kind: 'location-policy', location }),
                }]}
                loadingMessage="Loading location policies..."
                emptyMessage="No locations found for this customer."
                refetchOnMount="always"
              />
            ) : null}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-customer-prompt-profile`}
                title="Customer prompt profile"
                icon={EntityIcon.issues}
                action={{ label: 'Edit profile', onClick: () => setEditingCustomerSetting({ kind: 'prompt-profile' }) }}
                queryKey={[...customerSettingsQueryKeys.customer(customer.id), 'prompt-profile']}
                loadData={(state: DataTableState<CustomerPromptProfileRow>) => loadCustomerPromptProfileRow(customer.id, state)}
                tableKey="customers.detail.modules.customer-prompt-profile"
                columns={customerPromptProfileColumns}
                getRowCommands={() => [{ label: 'Edit', onClick: () => setEditingCustomerSetting({ kind: 'prompt-profile' }) }]}
                loadingMessage="Loading customer prompt profile..."
                emptyMessage="No customer prompt profile found."
                refetchOnMount="always"
              />
            ) : null}
            {canManageCustomer ? (
              failedModuleKeys.has('classes') ? (
                <CustomerModuleError module={{ key: 'classes', label: 'Classes' }} />
              ) : (
                <RelatedEntityModule
                  id={`${MODULE_ANCHOR_PREFIX}-classes`}
                  title="Classes"
                  icon={EntityIcon.classes}
                  action={session?.permissions.classes?.create ? { label: 'Create class', iconOnly: true, onClick: () => setIsCreateClassDrawerOpen(true) } : undefined}
                  viewAllTo={`/classes?${new URLSearchParams({ filterCustomerId: customer.id }).toString()}`}
                  queryKey={[...classTypesQueryKeys.customer(customer.id), 'module']}
                  loadData={(state: DataTableState<ClassType>) => getClassTypesRequest(state, { customerId: customer.id })}
                  tableKey="customers.detail.modules.classes"
                  columns={getClassTypeColumns({ showLocation: true })}
                  getRowCommands={(classType) => ClassTypeService.getRowActions(classType, {
                    canEdit: Boolean(session?.permissions.customers?.edit),
                    onEdit: setEditingClassType,
                  })}
                  loadingMessage="Loading classes..."
                  emptyMessage="No classes found."
                  refetchOnMount={false}
                />
              )
            ) : null}
            {canViewCoaches ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-coaches`}
                title="Coaches"
                icon={EntityIcon.classes}
                queryKey={coachesQueryKeys.customer(customer.id)}
                loadData={(state: DataTableState<CoachProfile>) => getCoachProfilesRequest(customer.id, state)}
                tableKey="customers.detail.modules.coaches"
                columns={coachColumns}
                getRowCommands={(coach) => [
                  ...(coachPermissions?.edit ? [{ label: 'Edit profile', onClick: () => { setCoachUserToCreate(null); setEditingCoachProfile(coach); setIsCoachDrawerOpen(true) } }] : []),
                ]}
                loadingMessage="Loading instructors..."
                emptyMessage="No instructors found for this customer."
                refetchOnMount="always"
              />
            ) : null}
            {canManageCustomer ? (
              failedModuleKeys.has('class-sessions') ? (
                <CustomerModuleError module={{ key: 'class-sessions', label: 'Class sessions' }} />
              ) : (
                <RelatedEntityModule
                  id={`${MODULE_ANCHOR_PREFIX}-class-sessions`}
                  title="Class sessions"
                  icon={EntityIcon.classes}
                  initialTotal={getInitialTotal('class-sessions')}
                  viewAllTo={`/class-sessions?${new URLSearchParams({ filterCustomerId: customer.id }).toString()}`}
                  queryKey={[...classSessionsQueryKeys.all, 'customer-module', customer.id]}
                  loadData={(state: DataTableState<ClassSession>) => getClassSessionsRequest(state, { customerId: customer.id })}
                  tableKey="customers.detail.modules.class-sessions"
                  columns={getClassSessionColumns({ showLocation: true })}
                  renderCard={(item, actions) => <ClassSessionListCard session={item} actions={actions} />}
                  getRowCommands={(classSession) => session?.permissions.classSessions?.edit && (classSession.status === 'SCHEDULED' || classSession.status === 'COMPLETED')
                    ? [{ label: 'Edit session', icon: PencilEdit02Icon, onClick: () => setEditingClassSession(classSession) }]
                    : []}
                  loadingMessage="Loading class sessions..."
                  emptyMessage="No class sessions found."
                  refetchOnMount={false}
                />
              )
            ) : null}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-client-contracts`}
                title="Client contracts"
                icon={EntityIcon.clientContracts}
                viewAllTo={`/client-contracts?${new URLSearchParams({ filterCustomerId: customer.id }).toString()}`}
                queryKey={clientContractsQueryKeys.customer(customer.id)}
                loadData={(state: DataTableState<ClientContract>) => getClientContractsRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.client-contracts"
                columns={getClientContractColumns({ showCustomer: false })}
                getRowCommands={(contract) => ClientContractService.getRowActions(contract, Boolean(session?.permissions.clientContracts?.edit))}
                loadingMessage="Loading client contracts..."
                emptyMessage="No client contracts found."
                refetchOnMount={false}
              />
            ) : null}
            {canManageCustomer ? (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-orders`}
                title="Orders"
                icon={EntityIcon.orders}
                viewAllTo={`/orders?${new URLSearchParams({ filterCustomerId: customer.id }).toString()}`}
                queryKey={ordersQueryKeys.customer(customer.id)}
                loadData={(state: DataTableState<Order>) => getOrdersRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.orders"
                columns={getOrderColumns({ showCustomer: false })}
                getRowCommands={(order) => OrderService.getRowActions(order, Boolean(permissions?.edit), Boolean(session?.permissions.orders?.edit || session?.permissions.orders?.delete))}
                loadingMessage="Loading orders..."
                emptyMessage="No orders found."
                refetchOnMount={false}
              />
            ) : null}
            {failedModuleKeys.has('products') ? (
              <CustomerModuleError module={{ key: 'products', label: 'Products' }} />
            ) : (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-products`}
                title="Products"
                icon={EntityIcon.products}
                initialTotal={getInitialTotal('products')}
                viewAllTo={makeViewAllTo('/products', customer)}
                queryKey={[...productsQueryKeys.all, 'customer-module', customer.id]}
                loadData={(state: DataTableState<Product>) => getProductsRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.products"
                columns={getProductColumns({ showCustomer: false })}
                getRowCommands={(product) => ProductManagementService.getRowActions(product, {
                  canEdit: Boolean(permissions?.edit),
                  onEdit: setEditingProduct,
                  onEditScope: setEditingProductScope,
                })}
                loadingMessage="Loading products..."
                emptyMessage="No products found."
                refetchOnMount={false}
              />
            )}
            {failedModuleKeys.has('devices') ? (
              <CustomerModuleError module={{ key: 'devices', label: 'Devices' }} />
            ) : (
              <RelatedEntityModule
                id={`${MODULE_ANCHOR_PREFIX}-devices`}
                title="Devices"
                icon={EntityIcon.devices}
                initialTotal={getInitialTotal('devices')}
                viewAllTo={makeViewAllTo('/devices', customer)}
                action={session?.permissions.devices?.create
                  ? { label: 'Add device', iconOnly: true, onClick: () => setIsCreateDeviceOpen(true) }
                  : undefined}
                queryKey={[...devicesQueryKeys.all, 'customer-module', customer.id]}
                loadData={(state: DataTableState<AccessDevice>) => getAccessDevicesRequest(state, { customerId: customer.id })}
                tableKey="customers.detail.modules.devices"
                columns={accessDeviceColumns}
                getRowCommands={(device) => session?.permissions.devices?.edit
                  ? [{ label: 'Edit', onClick: () => setEditingDevice(device) }]
                  : []}
                loadingMessage="Loading devices..."
                emptyMessage="No devices found."
                refetchOnMount={false}
              />
            )}
            {canViewAiSupportIssues ? <RelatedEntityModule
              id={`${MODULE_ANCHOR_PREFIX}-issues`}
              title="AI support issues"
              icon={EntityIcon.aiSupportIssues}
              viewAllTo={makeViewAllTo('/agent-support-issues', customer)}
              queryKey={[...aiSupportIssueQueryKeys.all, 'customer-module', customer.id]}
              loadData={(state: DataTableState<AiSupportIssue>) => getAiSupportIssuesRequest(state, { customerId: customer.id })}
              tableKey="customers.detail.modules.ai-support-issues"
              columns={aiSupportIssueColumns}
              pageSize={5}
              getRowCommands={(issue) => [{
                label: 'View details',
                onClick: () => navigate(ticketPath(issue.id)),
              }]}
              loadingMessage="Loading AI support issues..."
              emptyMessage="No AI support issues found for this customer."
              refetchOnMount="always"
            /> : null}
          </>
        ) : null}
      </DetailPageLayout>
      <CustomerSettingsEditDrawer
        open={Boolean(editingCustomerSetting)}
        onOpenChange={(open) => { if (!open) setEditingCustomerSetting(null) }}
        customerId={customer.id}
        customerName={customer.name}
        target={editingCustomerSetting}
      />
      <CreatePricingOptionDialog
        customerId={editingPricingOption?.organizationId ?? customer.id}
        currency={customer.currency ?? 'EUR'}
        option={editingPricingOption ?? undefined}
        open={isCreatePricingOptionOpen}
        onOpenChange={(open) => {
          setIsCreatePricingOptionOpen(open)
          if (!open) setEditingPricingOption(null)
        }}
      />
      <ClassTypeEditDrawer
        classType={editingClassType}
        open={Boolean(editingClassType)}
        onOpenChange={(open) => { if (!open) setEditingClassType(null) }}
      />
      {editingClassSession ? <ClassSessionEditDrawer
        session={editingClassSession}
        locationId={editingClassSession.locationId ?? editingClassSession.organizationId}
        timeZone={editingClassSession.timezone}
        open
        onOpenChange={(open) => { if (!open) setEditingClassSession(null) }}
      /> : null}
      <CreateClassTypeDrawer
        fixedCustomer={customer}
        open={isCreateClassDrawerOpen}
        onOpenChange={setIsCreateClassDrawerOpen}
      />
      <CoachProfileDrawer
        customerId={customer.id}
        customerName={customer.name}
        profile={editingCoachProfile}
        initialUserId={coachUserToCreate?.id}
        initialUserName={coachUserToCreate?.name}
        open={isCoachDrawerOpen}
        onOpenChange={(open) => {
          setIsCoachDrawerOpen(open)
          if (!open) { setEditingCoachProfile(null); setCoachUserToCreate(null) }
        }}
      />
      <AccessDeviceDrawer
        open={isCreateDeviceOpen || Boolean(editingDevice)}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateDeviceOpen(false)
            setEditingDevice(null)
          }
        }}
        fixedCustomer={customer}
        fixedOrganization={editingDevice ? getAccessDeviceOrganization(editingDevice) : undefined}
        device={editingDevice ?? undefined}
      />
      <ProductScopeDrawer
        product={editingProductScope}
        open={Boolean(editingProductScope)}
        onOpenChange={(open) => { if (!open) setEditingProductScope(null) }}
      />
      <ProductEditDrawer
        product={editingProduct}
        open={Boolean(editingProduct)}
        onOpenChange={(open) => { if (!open) setEditingProduct(null) }}
      />
    </>
  )
}
