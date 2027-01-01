import { StripeHomeAlert } from '@/features/integrations/StripeHomeAlert'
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
import { getNextClassSessionRequest } from '@/features/classes/api'
import { usePendingBookingsCount } from '@/features/bookings/use-pending-bookings-count'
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
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)
}

function formatChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? '0%' : 'New'
  const change = ((current - previous) / Math.abs(previous)) * 100
  const rounded = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(Math.abs(change))
  return `${change > 0 ? '+' : change < 0 ? '−' : ''}${rounded}%`
}

function MetricCard({ title, value, comparison, range, to, progress }: { title: string; value: ReactNode; comparison: ReactNode; range: string; to?: string; progress?: number | null }) {
  const card = <Card className={`h-full gap-3 rounded-[1.4rem] border-[#eee2d8] bg-white p-5 shadow-none ${to ? 'transition-colors group-hover:bg-[#fffaf4]' : ''}`} size="sm">
    <CardHeader className="gap-1 p-0">
      <CardDescription className="text-sm text-[#70615a]">{title}</CardDescription>
      <CardTitle className="text-3xl font-semibold tabular-nums text-[#2b1912]">{value}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-2 p-0">
      {progress != null ? <div className="h-2 overflow-hidden rounded-full bg-[#f0e5df]" role="meter" aria-label={`${title} progress`} aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-[#b84d2e]" style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} /></div> : null}
      <div className="text-sm font-medium text-[#6b3627]">{comparison}</div>
      <div className="text-xs text-[#70615a]">{range}</div>
    </CardContent>
  </Card>
  return to
    ? <Link to={to} className="ayana-one-metric-link group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={`${title}: view ${to === '/class-sessions' ? 'class sessions' : to === '/orders' ? 'orders' : 'bookings'}`}>{card}</Link>
    : card
}

type RevenueTab = 'all' | 'direct' | 'partners'

const partnerColors = ['#d8a15e', '#79aab9', '#a6b982', '#b398c9', '#d48593', '#80baa0', '#8e9ddd', '#c4ae75']

function integrationColor(index: number) {
  return partnerColors[index] ?? `hsl(${(205 + index * 137.508) % 360} 54% ${index % 2 ? 68 : 60}%)`
}

function RevenueSourceLegend({ source, currency, share }: { source: { label: string; current: number; color: string }; currency: string; share: string }) {
  return <div className="flex min-w-0 items-center gap-2 text-sm text-[#fff7ef]">
    <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: source.color }} />
    <span className="min-w-0 truncate" title={source.label}>{source.label}</span>
    <span className="ml-auto whitespace-nowrap font-semibold tabular-nums">{formatCurrency(source.current, currency)} · {share}</span>
  </div>
}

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
  const integrations = [...(data.partnerRevenueByIntegration ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.integrationId.localeCompare(b.integrationId))
  const integrationIds = [...new Set(integrations.map((item) => item.integrationId))]
  const integrationSources = integrations
    .filter((item) => Math.abs(item.current) >= 0.01)
    .map((item) => ({ id: item.integrationId, label: item.name.split(' — ')[0].trim(), currency: item.currency, current: item.current, color: integrationColor(integrationIds.indexOf(item.integrationId)) }))
  const unmatchedPartnerSources = (data.partnerRevenue ?? []).map((item) => {
    const accountedFor = integrationSources.filter((source) => source.currency === item.currency).reduce((sum, source) => sum + source.current, 0)
    return { id: 'other-partners', label: 'Other partners', currency: item.currency, current: Math.round((item.current - accountedFor) * 100) / 100, color: '#b7a08a' }
  }).filter((item) => Math.abs(item.current) >= 0.01)
  const sources = [
    ...(revenueTab === 'partners' ? [] : data.revenue.filter((item) => Math.abs(item.current) >= 0.01).map((item) => ({ id: 'direct', label: 'Direct', currency: item.currency, current: item.current, color: '#b84d2e' }))),
    ...(revenueTab === 'direct' ? [] : [...integrationSources, ...unmatchedPartnerSources]),
  ]
  const sourceCurrencies = [...new Set([...revenueBySource.map((item) => item.currency), ...sources.map((item) => item.currency)])].sort()

  const currentOccupancy = data.occupancy.current.rate
  const previousOccupancy = data.occupancy.previous.rate
  const occupancyValue = currentOccupancy == null
    ? '—'
    : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(currentOccupancy)
  const occupancyComparison = currentOccupancy == null || previousOccupancy == null
    ? <span className="font-normal text-muted-foreground">No scheduled capacity to compare</span>
    : <>{`${(currentOccupancy - previousOccupancy) > 0 ? '+' : ''}${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format((currentOccupancy - previousOccupancy) * 100)} pts`} <span className="font-normal text-muted-foreground">vs {data.comparison.label}</span></>

  return <div className="space-y-4">
    <Link to="/orders" className="grid gap-6 rounded-[1.6rem] bg-[#2c1812] p-6 text-[#fff7ef] transition-colors hover:bg-[#382018] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:p-8" aria-label="Revenue: view orders">
      <div className="space-y-3">
        <p className="text-sm text-[#ddc9bd]">Revenue · {revenueTab === 'all' ? 'All channels' : revenueTab === 'direct' ? 'Direct' : 'Partners'}</p>
        {revenueBySource.length ? revenueBySource.map((item) => <div key={item.currency} className="space-y-2">
          <div className="text-4xl font-semibold tabular-nums tracking-tight sm:text-5xl">{formatCurrency(item.current, item.currency)}</div>
          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.current >= item.previous ? 'bg-[#344539] text-[#a3e6ba]' : 'bg-[#593126] text-[#ffc2ad]'}`}>
            {formatChange(item.current, item.previous)} vs {data.comparison.label}
          </span>
        </div>) : <div className="text-4xl font-semibold">—</div>}
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-4">
        <p className="text-sm text-[#ddc9bd]">{formatRange(data.current.from, data.current.to)} compared with {formatRange(data.comparison.from, data.comparison.to)}</p>
        {sourceCurrencies.length ? sourceCurrencies.map((currency) => {
          const currencySources = sources.filter((source) => source.currency === currency)
          const directSources = currencySources.filter((source) => source.id === 'direct')
          const partnerSources = currencySources.filter((source) => source.id !== 'direct')
          const positiveTotal = currencySources.reduce((sum, source) => sum + Math.max(0, source.current), 0)
          const share = (amount: number) => positiveTotal > 0 ? Math.max(0, amount) / positiveTotal : 0
          const formatShare = (amount: number) => new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(share(amount))
          return <div key={currency} className="space-y-3">
            {sourceCurrencies.length > 1 ? <p className="text-xs font-semibold text-[#ddc9bd]">{currency}</p> : null}
            <div className="flex h-6 overflow-hidden rounded-full bg-[#5b4035]" aria-label={`Revenue breakdown in ${currency}`}>
              {currencySources.filter((source) => source.current > 0).map((source) => <div key={`${source.id}:${currency}`} title={`${source.label}: ${formatCurrency(source.current, currency)} (${formatShare(source.current)})`} style={{ flex: `0 0 ${share(source.current) * 100}%`, backgroundColor: source.color }} />)}
            </div>
            <p className="text-xs font-medium text-[#ddc9bd]">{revenueTab === 'partners' ? 'Share of partner revenue' : 'Share of total revenue'}</p>
            <div className="space-y-3">
              {directSources.length ? <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#ddc9bd]">Direct</p>
                {directSources.map((source) => <RevenueSourceLegend key={`${source.id}:${currency}`} source={source} currency={currency} share={formatShare(source.current)} />)}
              </div> : null}
              {partnerSources.length ? <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#ddc9bd]">Partners</p>
                {partnerSources.map((source) => <RevenueSourceLegend key={`${source.id}:${currency}`} source={source} currency={currency} share={formatShare(source.current)} />)}
              </div> : null}
            </div>
          </div>
        }) : <p className="text-sm text-[#ddc9bd]">No revenue in this period</p>}
      </div>
    </Link>
    <div className="grid gap-4 md:grid-cols-3">
      <MetricCard title="Bookings" value={formatNumber(data.bookings.current)} comparison={<>{formatChange(data.bookings.current, data.bookings.previous)} vs {data.comparison.label}</>} range={formatRange(data.current.from, data.current.to)} to="/bookings" />
      <MetricCard title="Occupancy" value={occupancyValue} comparison={occupancyComparison} range={`${formatNumber(data.occupancy.current.booked)} / ${formatNumber(data.occupancy.current.capacity)} spots · ${formatRange(data.current.from, data.current.to)}`} progress={currentOccupancy} to="/class-sessions" />
      <MetricCard title="Active members" value={formatNumber(data.activeMembers.current)} comparison={<>{formatChange(data.activeMembers.current, data.activeMembers.previous)} vs {data.comparison.label}</>} range={`Active memberships or contracts with credits remaining · ${formatRange(data.current.from, data.current.to)}`} />
    </div>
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
  const locationScope = session?.currentOrganization?.id
    ? readSelectedLocationScope(session.currentOrganization.id)
    : null
  const pendingLocationId = locationScope && locationScope !== ALL_LOCATIONS_SCOPE ? locationScope : undefined
  const pendingBookingsCount = usePendingBookingsCount(customerContextId, pendingLocationId, canViewPendingBookings)
  const customerHomeModules = useMemo(() => [
    { key: 'summary-report', label: 'Summary Report' },
    ...(canViewPendingBookings ? [{ key: 'pending-bookings', label: 'Pending Bookings', count: pendingBookingsCount.data }] : []),
  ], [canViewPendingBookings, pendingBookingsCount.data])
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
  const locationId = mode === 'customer'
    ? pendingLocationId
    : searchParams.has('locationId')
      ? searchParams.get('locationId') || undefined
      : savedFilters?.locationId
  const query = useQuery({
    queryKey: ['reports', 'overview', period, customerId, locationId],
    queryFn: () => getDashboardOverviewRequest({ period, customerId, locationId }),
    enabled: Boolean(session),
  })
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const nextSession = useQuery({
    queryKey: ['home', 'next-session', mode, mode === 'customer' ? customerContextId : customerId, locationId],
    queryFn: () => getNextClassSessionRequest(mode === 'customer' ? customerContextId : customerId, locationId),
    enabled: Boolean(session),
    refetchInterval: 60_000,
  })
  const sessionInProgress = nextSession.data
    && new Date(nextSession.data.startTime).getTime() <= now
    && now < new Date(nextSession.data.endTime).getTime()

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
        <Select items={periodOptions} value={period} onValueChange={(value) => setPeriod(value as DashboardPeriod)}>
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

      {query.isPending ? <div className="space-y-4"><Skeleton className="h-52 rounded-[1.6rem]" /><div className="grid gap-4 md:grid-cols-3">{periodOptions.slice(0, 3).map((option) => <Skeleton key={option.value} className="h-36 rounded-xl" />)}</div></div> : null}
      {query.isError ? <Card className="border-destructive/30 p-5" size="sm"><p className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : 'Could not load business overview.'}</p></Card> : null}
      {query.data ? <DashboardMetrics data={query.data} revenueTab={revenueTab} /> : null}
      {nextSession.data ? <Link to={`/class-sessions/${encodeURIComponent(nextSession.data.id)}`} className="block rounded-[1.4rem] border border-[#eee2d8] bg-white p-5 text-[#2b1912] transition-colors hover:bg-[#fffaf4]">
        <p className="text-sm font-semibold text-[#a83920]">{sessionInProgress ? 'Current session' : 'Next session'}</p>
        <h3 className="mt-1 text-xl font-semibold">{nextSession.data.className || 'Class session'}</h3>
        <p className="mt-1 text-sm text-[#70615a]">{new Date(nextSession.data.startTime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {nextSession.data.locationName}{nextSession.data.coachName ? ` · ${nextSession.data.coachName}` : ''} · {nextSession.data.bookedCount} / {nextSession.data.capacity} booked</p>
      </Link> : null}
    </section>

  if (isCustomerManagerOrAbove) {
    return <DetailPageLayout
      header={{ title: resolvedHeaderTitle, subtitle: 'Your studio activity.', subtitleFirst: Boolean(headerTitle), commands: headerAction, className: headerTitle ? 'ayana-one-home-header' : undefined }}
      modules={customerHomeModules}
      aside={null}
    >
      {headerTitle && session?.permissions.integrations?.view && customerContextId !== 'none' && (
        <StripeHomeAlert customerId={customerContextId} canConnect={Boolean(session.permissions.integrations.create)} />
      )}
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
