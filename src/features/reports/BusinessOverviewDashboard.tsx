import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DetailCard } from '@/components/app/DetailCard'
import { DetailPageLayout } from '@/components/app/detail-page-layout'
import { EntityIcon } from '@/components/app/entity-icons'
import { PendingBookingsModule } from '@/features/bookings/PendingBookingsModule'
import { getAppMode } from '@/features/app/app-mode'
import { useConnect } from '@/features/app/use-connect'
import { getDashboardOverviewRequest, type DashboardOverview, type DashboardPeriod } from '@/features/reports/api'
import { getLocalStorage, setLocalStorage } from '@/utils/storage-utils'
import { ALL_LOCATIONS_SCOPE, readSelectedLocationScope } from '@/features/organizations/storage'

type SavedHomeFilters = {
  period?: DashboardPeriod
  customerId?: string
  locationId?: string
}

const periodOptions: Array<{ value: DashboardPeriod; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'LAST_WEEK', label: 'Last week' },
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'MONTH_TO_DATE', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
]

function isDashboardPeriod(value: string | null): value is DashboardPeriod {
  return periodOptions.some((option) => option.value === value)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`))
}

function formatRange(from: string, to: string) {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
}

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

function formatChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? '0%' : 'New'
  const change = ((current - previous) / Math.abs(previous)) * 100
  const rounded = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(Math.abs(change))
  return `${change > 0 ? '+' : change < 0 ? '−' : ''}${rounded}%`
}

function MetricCard({ title, value, comparison, range, to }: { title: string; value: ReactNode; comparison: ReactNode; range: string; to?: string }) {
  const card = <Card className={`gap-3 p-5 ${to ? 'h-full transition-colors group-hover:bg-accent/50' : ''}`} size="sm">
    <CardHeader className="gap-1 p-0">
      <CardDescription>{title}</CardDescription>
      <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-1 p-0">
      <div className="text-sm font-medium">{comparison}</div>
      <div className="text-xs text-muted-foreground">{range}</div>
    </CardContent>
  </Card>
  return to
    ? <Link to={to} className="ayana-one-metric-link group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={`${title}: view ${to === '/orders' ? 'orders' : 'bookings'}`}>{card}</Link>
    : card
}

type RevenueTab = 'all' | 'direct' | 'partners'

function DashboardMetrics({ data, revenueTab }: { data: DashboardOverview; revenueTab: RevenueTab }) {
  const revenueBySource = useMemo(() => {
    const direct = data.revenue
    const partners = data.partnerRevenue ?? []
    if (revenueTab === 'direct') return direct
    if (revenueTab === 'partners') return partners
    const currencies = [...new Set([...direct.map((item) => item.currency), ...partners.map((item) => item.currency)])].sort()
    return currencies.map((currency) => ({
      currency,
      current: (direct.find((item) => item.currency === currency)?.current ?? 0) + (partners.find((item) => item.currency === currency)?.current ?? 0),
      previous: (direct.find((item) => item.currency === currency)?.previous ?? 0) + (partners.find((item) => item.currency === currency)?.previous ?? 0),
    }))
  }, [data.partnerRevenue, data.revenue, revenueTab])
  const revenueValue = revenueBySource.length
    ? <div className="space-y-0.5">{revenueBySource.map((item) => <div key={item.currency}>{formatCurrency(item.current, item.currency)}</div>)}</div>
    : '—'
  const revenueComparison = revenueBySource.length
    ? <div className="space-y-0.5">{revenueBySource.map((item) => <div key={item.currency}>{formatChange(item.current, item.previous)} <span className="font-normal text-muted-foreground">vs {data.comparison.label}</span></div>)}</div>
    : <span className="font-normal text-muted-foreground">No revenue in this period</span>

  const currentOccupancy = data.occupancy.current.rate
  const previousOccupancy = data.occupancy.previous.rate
  const occupancyValue = currentOccupancy == null
    ? '—'
    : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(currentOccupancy)
  const occupancyComparison = currentOccupancy == null || previousOccupancy == null
    ? <span className="font-normal text-muted-foreground">No scheduled capacity to compare</span>
    : <>{`${(currentOccupancy - previousOccupancy) > 0 ? '+' : ''}${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format((currentOccupancy - previousOccupancy) * 100)} pts`} <span className="font-normal text-muted-foreground">vs {data.comparison.label}</span></>

  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <MetricCard title="Revenue" value={revenueValue} comparison={revenueComparison} range={formatRange(data.current.from, data.current.to)} to="/orders" />
    <MetricCard title="Bookings" value={formatNumber(data.bookings.current)} comparison={<>{formatChange(data.bookings.current, data.bookings.previous)} <span className="font-normal text-muted-foreground">vs {data.comparison.label}</span></>} range={formatRange(data.current.from, data.current.to)} to="/bookings" />
    <MetricCard title="Occupancy" value={occupancyValue} comparison={occupancyComparison} range={`${formatRange(data.current.from, data.current.to)} · ${formatNumber(data.occupancy.current.booked)} / ${formatNumber(data.occupancy.current.capacity)} spots`} />
    <MetricCard title="Active members" value={formatNumber(data.activeMembers.current)} comparison={<>{formatChange(data.activeMembers.current, data.activeMembers.previous)} <span className="font-normal text-muted-foreground">vs {data.comparison.label}</span></>} range={`At the end of ${formatDate(data.current.to)}`} />
  </div>
}

export function BusinessOverviewDashboard({ headerAction, headerTitle }: { headerAction?: ReactNode; headerTitle?: string } = {}) {
  const { session } = useConnect()
  const [searchParams, setSearchParams] = useSearchParams()
  const [revenueTab, setRevenueTab] = useState<RevenueTab>('all')
  const mode = getAppMode()
  const customerContextId = session?.currentOrganization?.id ?? 'none'
  const filterStorageKey = session?.user.id
    ? `ayana.admin.home.filters.v1:${mode}:${session.user.id}:${mode === 'customer' ? customerContextId : 'all'}`
    : null
  const savedFilters = filterStorageKey ? getLocalStorage<SavedHomeFilters>(filterStorageKey) : null
  const membership = session?.user.customerMemberships.find((item) => item.customerId === session.currentOrganization?.id)
  const defaultPeriod: DashboardPeriod = mode === 'admin' || membership?.role !== 'MANAGER' ? 'LAST_30_DAYS' : 'TODAY'
  const isCustomerManagerOrAbove = mode === 'customer'
    && ['OWNER', 'ADMIN', 'MANAGER'].includes(membership?.role ?? '')
  const resolvedHeaderTitle = headerTitle ?? (isCustomerManagerOrAbove ? 'Home' : 'Business overview')
  const canViewPendingBookings = Boolean(isCustomerManagerOrAbove && session?.permissions.bookings?.view)
  const customerHomeModules = useMemo(() => [
    { key: 'summary-report', label: 'Summary Report' },
    ...(canViewPendingBookings ? [{ key: 'pending-bookings', label: 'Pending Bookings' }] : []),
  ], [canViewPendingBookings])
  const locationScope = session?.currentOrganization?.id
    ? readSelectedLocationScope(session.currentOrganization.id)
    : null
  const pendingLocationId = locationScope && locationScope !== ALL_LOCATIONS_SCOPE ? locationScope : undefined
  const requestedPeriod = searchParams.get('period')
  const period = isDashboardPeriod(requestedPeriod)
    ? requestedPeriod
    : savedFilters && isDashboardPeriod(savedFilters.period ?? null)
      ? savedFilters.period
      : defaultPeriod
  const customerId = mode === 'admin'
    ? searchParams.has('customerId')
      ? searchParams.get('customerId') || undefined
      : savedFilters?.customerId
    : undefined
  const locationId = searchParams.has('locationId')
    ? searchParams.get('locationId') || undefined
    : savedFilters?.locationId
  const query = useQuery({
    queryKey: ['reports', 'overview', period, customerId, locationId],
    queryFn: () => getDashboardOverviewRequest({ period, customerId, locationId }),
    enabled: Boolean(session),
  })

  useEffect(() => {
    if (!filterStorageKey) return
    setLocalStorage<SavedHomeFilters>(filterStorageKey, {
      period,
      ...(customerId ? { customerId } : {}),
      ...(locationId ? { locationId } : {}),
    })
  }, [filterStorageKey, period, customerId, locationId])

  const setPeriod = (value: DashboardPeriod) => {
    const next = new URLSearchParams(searchParams)
    next.set('period', value)
    setSearchParams(next)
    if (filterStorageKey) {
      setLocalStorage<SavedHomeFilters>(filterStorageKey, {
        period: value,
        ...(customerId ? { customerId } : {}),
        ...(locationId ? { locationId } : {}),
      })
    }
  }

  const summaryContent = <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Performance</h2>
          {query.data ? <p className="text-sm text-muted-foreground">{formatRange(query.data.current.from, query.data.current.to)} compared with {query.data.comparison.label} ({formatRange(query.data.comparison.from, query.data.comparison.to)})</p> : null}
        </div>
        <Select value={period} onValueChange={(value) => setPeriod(value as DashboardPeriod)}>
          <SelectTrigger className="w-[180px]" aria-label="Select dashboard period"><SelectValue /></SelectTrigger>
          <SelectContent>{periodOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      <Tabs value={revenueTab} onValueChange={(value) => setRevenueTab(value as RevenueTab)}>
        <TabsList aria-label="Revenue source">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="direct">Direct</TabsTrigger>
          <TabsTrigger value="partners">Partners</TabsTrigger>
        </TabsList>
      </Tabs>

      {query.isPending ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{periodOptions.slice(0, 4).map((option) => <Skeleton key={option.value} className="h-32 rounded-xl" />)}</div> : null}
      {query.isError ? <Card className="border-destructive/30 p-5" size="sm"><p className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : 'Could not load business overview.'}</p></Card> : null}
      {query.data ? <DashboardMetrics data={query.data} revenueTab={revenueTab} /> : null}
    </section>

  if (isCustomerManagerOrAbove) {
    return <DetailPageLayout
      header={{ title: resolvedHeaderTitle, subtitle: 'Your studio activity.', subtitleFirst: Boolean(headerTitle), commands: headerAction, className: headerTitle ? 'ayana-one-home-header' : undefined }}
      modules={customerHomeModules}
      aside={null}
    >
      <DetailCard id="module-summary-report" icon={EntityIcon.data} title="Summary Report">
        {summaryContent}
      </DetailCard>
      {canViewPendingBookings ? <PendingBookingsModule customerId={customerContextId} locationId={pendingLocationId} /> : null}
    </DetailPageLayout>
  }

  return <>
    <PageHeader title={resolvedHeaderTitle} subtitle={headerTitle ? 'Your studio activity.' : 'Monitor bookings, occupancy, revenue and active members.'} subtitleFirst={Boolean(headerTitle)} className={headerTitle ? 'ayana-one-home-header' : undefined} />
    <section className="space-y-5 p-4 md:p-6">{summaryContent}</section>
  </>
}
