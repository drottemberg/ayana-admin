import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Link } from 'react-router-dom'
import Tick02Icon from '@hugeicons/core-free-icons/Tick02Icon'
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon'
import { HugeiconsIcon } from '@hugeicons/react'
import { toast } from 'sonner'

import {
  DetailPageLayout,
  RelatedEntityModule,
} from '@/components/app/detail-page-layout'
import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useConnect } from '@/features/app/use-connect'
import { getAppMode } from '@/features/app/app-mode'
import {
  getMyCoachCoverageRequestsRequest,
  getMyCoachSessionsRequest,
  getCoachProfileRequest,
  releaseCoachSessionRequest,
  type CoachCoverageRequest,
} from '@/features/coaches/api'
import { CoachHomeSummary } from '@/features/coaches/CoachHomeSummary'
import { coachesQueryKeys } from '@/features/coaches/query-keys'
import { claimCoachSession } from '@/features/coaches/claim-coach-session'
import { bookingsQueryKeys } from '@/features/bookings/query-keys'
import { PendingBookingsModule } from '@/features/bookings/PendingBookingsModule'
import { usePendingBookingsCount } from '@/features/bookings/use-pending-bookings-count'
import { BookingCardDayGroup, BookingListCard, bookingCreatedDateKey } from '@/features/bookings/BookingListCard'
import { getBookingsRequest } from '@/features/bookings/api'
import { classSessionsQueryKeys } from '@/features/classes/query-keys'
import { getClassSessionsRequest } from '@/features/classes/api'
import { ClassSessionListCard } from '@/features/classes/class-session-columns'
import { formatClassSessionTime } from '@/features/classes/time-zone'
import { getLocationRequest } from '@/features/locations/api'
import type { Booking } from '@/types/booking'
import type { ClassSession } from '@/types/class-type'
import { UserRequestStatus, UserRequestType, type UserRequest } from '@/types/user-request'
import { getUserRequestsPageRequest } from '@/features/user-requests/api'
import { userRequestsQueryKeys } from '@/features/user-requests/query-keys'
import { UserRequestService } from '@/features/user-requests/user-request-service'
import { InviteListCard } from '@/features/user-requests/InviteListCard'
import { CustomerRole } from '@/types/membership'
import { ALL_LOCATIONS_SCOPE, readSelectedLocationScope } from '@/features/organizations/storage'
import { EntityIcon } from '@/components/app/entity-icons'
import { Modals } from '@/providers/modal'
import { formatDateTime } from '@/utils/date-utils'
import { BusinessOverviewDashboard } from '@/features/reports/BusinessOverviewDashboard'
import { HomeAccessQr } from '@/features/devices/HomeAccessQr'

const MODULE_ANCHOR_PREFIX = 'module'

function useHomeGreeting(firstName?: string) {
  const [hour, setHour] = useState(() => new Date().getHours())

  useEffect(() => {
    const timer = window.setInterval(() => setHour(new Date().getHours()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const greeting = hour >= 5 && hour < 12
    ? 'Good morning'
    : hour >= 12 && hour < 18
      ? 'Good afternoon'
      : 'Good night'
  const name = firstName?.trim()
  return name ? `${greeting}, ${name}` : greeting
}

type HomeInviteRow = UserRequest & Record<string, unknown>
type HomeSessionRow = ClassSession & Record<string, unknown>
type HomeBookingRow = Booking & Record<string, unknown>

function toTableResult<T extends Record<string, unknown>>(rows: T[], state: DataTableState<T>): DataTableAsyncResult<T> {
  const pageSize = state.pagination.pageSize
  const start = state.pagination.pageIndex * pageSize
  return {
    items: rows.slice(start, start + pageSize),
    count: rows.length,
    pageCount: Math.ceil(rows.length / pageSize),
  }
}

function localDayKey(value: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value)
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${values.year}-${values.month}-${values.day}`
}

const inviteColumns: ColumnDef<HomeInviteRow>[] = [
  { id: 'sender', header: 'From', cell: ({ row }) => row.original.senderName || '-' },
  { id: 'details', header: 'Details', cell: ({ row }) => UserRequestService.getMetadataText(row.original) },
  { accessorKey: 'createdAt', header: 'Received', cell: ({ row }) => formatDateTime(row.original.createdAt, '-') },
  {
    id: 'actions',
    header: '',
    cell: ({ row }) => {
      const request = row.original
      const run = (action: Promise<void>, fallback: string) => {
        void action.catch((error: unknown) => {
          toast.error(error instanceof Error ? error.message : fallback)
        })
      }

      return (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            className="bg-green-600 text-white hover:bg-green-700"
            aria-label="Accept invitation"
            onClick={(event) => {
              event.stopPropagation()
              run(UserRequestService.accept(request), 'Could not accept invitation.')
            }}
          >
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} /> Accept
          </Button>
          <Button
            size="sm"
            variant="destructive"
            className="bg-red-600 text-white hover:bg-red-700"
            aria-label="Reject invitation"
            onClick={(event) => {
              event.stopPropagation()
              run(UserRequestService.reject(request), 'Could not reject invitation.')
            }}
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} /> Reject
          </Button>
        </div>
      )
    },
  },
]

function getHomeSessionColumns(options: {
  allowClaim?: boolean
  claimingSessionId?: string | null
  onClaim?: (session: HomeSessionRow) => void
} = {}): ColumnDef<HomeSessionRow>[] {
  return [
    {
      id: 'class',
      header: 'Class',
      cell: ({ row }) => {
        const session = row.original
        const locationId = session.locationId || session.organizationId
        return (
          <Link
            to={`/class-sessions/${encodeURIComponent(session.id)}?locationId=${encodeURIComponent(locationId)}`}
            className="font-medium underline-offset-2 hover:underline"
          >
            {session.className || session.classTypeId}
          </Link>
        )
      },
    },
    { id: 'starts', header: 'Starts', cell: ({ row }) => formatClassSessionTime(row.original.startTime, row.original.timezone) },
    {
      id: 'capacity',
      header: 'Bookings',
      cell: ({ row }) => {
        const session = row.original
        const pendingCount = Math.max(0, session.pendingApprovalCount ?? 0)
        return <div className="flex items-center gap-1.5">
          <span>{Math.max(0, session.bookedCount - pendingCount)} / {session.capacity}</span>
          {pendingCount > 0 ? <Badge variant="outline" className="border-amber-400 bg-amber-100 text-xs text-amber-900">{pendingCount} pending</Badge> : null}
        </div>
      },
    },
    {
      accessorKey: 'coachName',
      header: 'Coach',
      cell: ({ row }) => {
        const session = row.original
        const canClaim = options.allowClaim
          && !session.coachId
          && !session.coachName
          && session.status === 'SCHEDULED'
          && new Date(session.startTime).getTime() >= Date.now()
        if (canClaim) {
          return <Button type="button" size="sm" variant="outline" disabled={options.claimingSessionId === session.id} onClick={(event) => { event.stopPropagation(); options.onClaim?.(session) }}>{options.claimingSessionId === session.id ? 'Claiming…' : 'Claim'}</Button>
        }
        return session.coachName || '-'
      },
    },
    { accessorKey: 'locationName', header: 'Location', cell: ({ row }) => row.original.locationName || '-' },
  ]
}

const bookingColumns: ColumnDef<HomeBookingRow>[] = [
  {
    id: 'member',
    header: 'Member',
    cell: ({ row }) => {
      const booking = row.original
      const name = [booking.user.firstName, booking.user.lastName].filter(Boolean).join(' ')
      return (
        <Link to={`/users/${encodeURIComponent(booking.user.id)}`} className="underline-offset-2 hover:underline">
          {name || booking.user.email || booking.user.id}
        </Link>
      )
    },
  },
  {
    id: 'class',
    header: 'Class',
    cell: ({ row }) => {
      const booking = row.original
      return (
        <Link to={`/bookings/${encodeURIComponent(booking.id)}`} className="font-medium underline-offset-2 hover:underline">
          {booking.className || booking.sessionId}
        </Link>
      )
    },
  },
  { accessorKey: 'startsAt', header: 'Session', cell: ({ row }) => row.original.startsAt ? formatDateTime(row.original.startsAt) : '-' },
  { accessorKey: 'status', header: 'Status', cell: ({ row }) => <Badge variant="outline">{row.original.status.replaceAll('_', ' ')}</Badge> },
]

function scopedListUrl(path: string, customerId: string, locationId: string | null, coachId: string, upcoming = false) {
  const params = new URLSearchParams({ filterCustomerId: customerId, filterCoachId: coachId })
  if (upcoming) params.set('dateMode', 'upcoming')
  if (locationId) params.set('filterLocationId', locationId)
  return `${path}?${params.toString()}`
}

async function loadSessions(state: DataTableState<HomeSessionRow>, filter: (session: ClassSession) => boolean) {
  const sessions = await getMyCoachSessionsRequest()
  return toTableResult(sessions.filter(filter) as HomeSessionRow[], state)
}

export default function HomePage() {
  const { session } = useConnect()
  const greeting = useHomeGreeting(session?.user.firstName)
  const queryClient = useQueryClient()
  const [claimingSessionId, setClaimingSessionId] = useState<string | null>(null)
  const customerId = session?.currentOrganization?.id ?? null
  const userId = String(session?.user.id ?? '')
  const membership = session?.user.customerMemberships.find((item) => item.customerId === customerId)
  const isCoach = membership?.role === CustomerRole.INSTRUCTOR
  const isFrontDesk = membership?.role === CustomerRole.FRONT_DESK
  const locationScope = customerId && getAppMode() === 'customer' ? readSelectedLocationScope(customerId) : null
  const locationId = locationScope && locationScope !== ALL_LOCATIONS_SCOPE ? locationScope : null
  const locationQuery = useMemo(() => ({ customerId, locationId }), [customerId, locationId])
  async function claimSession(item: HomeSessionRow) {
    await claimCoachSession(item, queryClient, setClaimingSessionId)
  }
  async function requestCover(item: HomeSessionRow) {
    if (item.coachId !== userId || item.status !== 'SCHEDULED' || new Date(item.startTime).getTime() < Date.now()) return
    const confirmed = await Modals.confirm({ operation: 'request cover for this session' })
    if (!confirmed) return
    try {
      await releaseCoachSessionRequest(item.id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['coaches'] }),
      ])
      toast.success('Other qualified coaches have been notified to claim this session.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not request a cover.')
    }
  }
  const coachSessionCommands = (item: HomeSessionRow) => item.coachId === userId
    && item.status === 'SCHEDULED'
    && new Date(item.startTime).getTime() >= Date.now()
    ? [{ label: 'Request cover', onClick: () => { void requestCover(item) } }]
    : []
  const sessionColumns = getHomeSessionColumns()
  const claimableSessionColumns = getHomeSessionColumns({
    allowClaim: isCoach,
    claimingSessionId,
    onClaim: (item) => { void claimSession(item) },
  })
  const selectedLocation = useQuery({
    queryKey: ['home', 'location', locationQuery.customerId, locationQuery.locationId],
    queryFn: () => getLocationRequest(locationQuery.locationId!),
    enabled: Boolean(locationQuery.customerId && locationQuery.locationId),
  })
  const pendingInvites = useQuery({
    queryKey: [...userRequestsQueryKeys.all, 'home', getAppMode(), userId, 'received', 'pending-count'],
    queryFn: () => getUserRequestsPageRequest({
      pagination: { pageIndex: 0, pageSize: 1 },
      sorting: [],
      search: '',
      filters: {},
    } as DataTableState<HomeInviteRow>, 'RECEIVED', {
      status: [UserRequestStatus.PENDING],
      type: [UserRequestType.ORG_INVITE],
    }),
    enabled: Boolean(session?.user.id),
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const hasPendingInvites = pendingInvites.isSuccess
    && !pendingInvites.isFetching
    && (pendingInvites.data.count > 0)

  const canViewSessions = Boolean(isCoach && session?.permissions.classSessions?.view)
  const canViewFrontDeskSessions = Boolean(isFrontDesk && session?.permissions.classSessions?.view)
  const canViewFrontDeskPendingBookings = Boolean(isFrontDesk && session?.permissions.bookings?.view)
  const pendingBookingsCount = usePendingBookingsCount(customerId, locationId, canViewFrontDeskPendingBookings)
  const canViewBookings = Boolean(isCoach && session?.permissions.bookings?.view)
  const showCoachModules = Boolean(customerId && userId && isCoach)
  const myCoachProfile = useQuery({
    queryKey: [...coachesQueryKeys.all, 'profile', customerId, userId],
    queryFn: () => getCoachProfileRequest(customerId!, userId),
    enabled: showCoachModules,
  })
  const todayKey = locationId && selectedLocation.data?.timezone
    ? localDayKey(new Date(), selectedLocation.data.timezone)
    : localDayKey(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')

  const modules = useMemo(() => [
    ...(hasPendingInvites ? [{ key: 'received-invites', label: 'Received invites' }] : []),
    ...(canViewFrontDeskPendingBookings ? [{ key: 'pending-bookings', label: 'Pending Bookings', count: pendingBookingsCount.data }] : []),
    ...(canViewFrontDeskSessions ? [{ key: 'upcoming-sessions', label: 'Upcoming sessions' }] : []),
    ...(canViewSessions ? [
      { key: 'summary-report', label: 'Summary report' },
      { key: 'day-planning', label: 'Day planning' },
      { key: 'upcoming-sessions', label: 'Upcoming sessions' },
      { key: 'sessions-to-claim', label: 'Sessions to claim' },
    ] : []),
    ...(canViewBookings ? [{ key: 'last-bookings', label: 'Last bookings' }] : []),
  ], [canViewBookings, canViewSessions, canViewFrontDeskSessions, canViewFrontDeskPendingBookings, hasPendingInvites, pendingBookingsCount.data])

  const hasBusinessDashboard = getAppMode() === 'admin'
    || membership?.role === CustomerRole.OWNER
    || membership?.role === CustomerRole.ADMIN
    || membership?.role === CustomerRole.MANAGER

  const sessionListUrl = customerId ? scopedListUrl('/class-sessions', customerId, locationId, userId, true) : '/class-sessions'
  const bookingListUrl = customerId ? scopedListUrl('/bookings', customerId, locationId, userId) : '/bookings'
  const accessQr = getAppMode() === 'customer' ? <HomeAccessQr customerId={customerId} userId={userId} /> : null

  if (hasBusinessDashboard) return <BusinessOverviewDashboard headerAction={accessQr} headerTitle={greeting} />

  return (
    <DetailPageLayout
      header={{
        title: greeting,
        subtitle: showCoachModules ? 'Your coaching activity.' : 'Your studio activity.',
        subtitleFirst: true,
        className: 'ayana-one-home-header',
        commands: <div className="flex items-center gap-2">{accessQr}</div>,
      }}
      modules={modules}
      aside={null}
    >
      {showCoachModules && myCoachProfile.data && (!myCoachProfile.data.bio?.trim() || !myCoachProfile.data.imageUrl || myCoachProfile.data.specialties.length === 0) && <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Your coach profile is incomplete. <Link className="font-semibold underline" to="/coach-profile">Edit coach profile in Settings</Link>.</p>}
      {showCoachModules && customerId && <CoachHomeSummary customerId={customerId} onRequestCover={(id) => { void getMyCoachSessionsRequest().then((items) => { const item = items.find((session) => session.id === id); if (item) void requestCover(item as HomeSessionRow) }) }} />}
      {session && hasPendingInvites ? (
        <RelatedEntityModule<HomeInviteRow>
          id={`${MODULE_ANCHOR_PREFIX}-received-invites`}
          title="Received invites"
          icon={EntityIcon.users}
          columns={inviteColumns}
          renderCard={(request) => {
            const run = (action: Promise<void>, fallback: string) => {
              void action.catch((error: unknown) => {
                toast.error(error instanceof Error ? error.message : fallback)
              })
            }
            return <InviteListCard
              request={request}
              quickActions={
                <div className="flex flex-wrap justify-end gap-1.5">
                  <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" aria-label="Accept invitation" onClick={(event) => { event.stopPropagation(); run(UserRequestService.accept(request), 'Could not accept invitation.') }}>
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} /> Accept
                  </Button>
                  <Button size="sm" variant="destructive" className="bg-red-600 text-white hover:bg-red-700" aria-label="Reject invitation" onClick={(event) => { event.stopPropagation(); run(UserRequestService.reject(request), 'Could not reject invitation.') }}>
                    <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} /> Reject
                  </Button>
                </div>
              }
            />
          }}
          queryKey={[...userRequestsQueryKeys.all, 'home', getAppMode(), userId, 'received', 'pending']}
          loadData={async (state) => {
            const result = await getUserRequestsPageRequest(state, 'RECEIVED', {
              status: [UserRequestStatus.PENDING],
              type: [UserRequestType.ORG_INVITE],
            })
            return { ...result, items: result.items as HomeInviteRow[] }
          }}
          tableKey="home.received-invites"
          emptyMessage="No active invitations."
          loadingMessage="Loading invitations…"
          errorMessage="Could not load invitations."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}

      {canViewFrontDeskPendingBookings && customerId ? <PendingBookingsModule customerId={customerId} locationId={locationId ?? undefined} /> : null}

      {showCoachModules && canViewSessions ? (
        <RelatedEntityModule<HomeSessionRow>
          id={`${MODULE_ANCHOR_PREFIX}-day-planning`}
          title="Day planning"
          icon={EntityIcon.classes}
          columns={sessionColumns}
          renderCard={(item, actions) => <ClassSessionListCard session={item} actions={actions} />}
          queryKey={[...classSessionsQueryKeys.all, 'home', 'day', customerId, locationId, userId, todayKey]}
          loadData={(state) => loadSessions(state, (item) =>
            item.status === 'SCHEDULED'
              && localDayKey(new Date(item.startTime), item.timezone || 'UTC') === localDayKey(new Date(), item.timezone || 'UTC'),
          )}
          tableKey="home.coach-day-planning"
          getRowCommands={coachSessionCommands}
          emptyMessage="No sessions scheduled for today."
          loadingMessage="Loading today's sessions…"
          errorMessage="Could not load today's sessions."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}

      {canViewFrontDeskSessions && customerId ? (
        <RelatedEntityModule<HomeSessionRow>
          id={`${MODULE_ANCHOR_PREFIX}-upcoming-sessions`}
          title="Upcoming sessions"
          icon={EntityIcon.classes}
          columns={sessionColumns}
          renderCard={(item, actions) => <ClassSessionListCard session={item} actions={actions} />}
          queryKey={[...classSessionsQueryKeys.all, 'home', 'front-desk-upcoming', customerId, locationId]}
          viewAllTo={`/class-sessions?${new URLSearchParams({ filterCustomerId: customerId, ...(locationId ? { filterLocationId: locationId } : {}) })}`}
          viewAllMinCount={0}
          loadData={(state) => getClassSessionsRequest(state as DataTableState<ClassSession>, {
            customerId,
            ...(locationId ? { locationId } : {}),
            status: ['SCHEDULED'],
            endingAfter: new Date().toISOString(),
          }) as Promise<DataTableAsyncResult<HomeSessionRow>>}
          tableKey="home.front-desk-upcoming-sessions"
          emptyMessage="No running or upcoming sessions."
          loadingMessage="Loading running and upcoming sessions…"
          errorMessage="Could not load sessions."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}

      {showCoachModules && canViewSessions ? (
        <RelatedEntityModule<HomeSessionRow>
          id={`${MODULE_ANCHOR_PREFIX}-upcoming-sessions`}
          title="Upcoming sessions"
          icon={EntityIcon.classes}
          columns={sessionColumns}
          renderCard={(item, actions) => <ClassSessionListCard session={item} actions={actions} />}
          queryKey={[...classSessionsQueryKeys.all, 'home', 'upcoming', customerId, locationId, userId]}
          viewAllTo={sessionListUrl}
          viewAllMinCount={0}
          loadData={(state) => {
            const now = Date.now()
            return loadSessions(state, (item) => item.status === 'SCHEDULED' && new Date(item.startTime).getTime() >= now)
          }}
          tableKey="home.coach-upcoming-sessions"
          getRowCommands={coachSessionCommands}
          emptyMessage="No upcoming sessions assigned to you."
          loadingMessage="Loading upcoming sessions…"
          errorMessage="Could not load upcoming sessions."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}

      {showCoachModules && canViewSessions ? (
        <RelatedEntityModule<HomeSessionRow>
          id={`${MODULE_ANCHOR_PREFIX}-sessions-to-claim`}
          title="Sessions to claim"
          icon={EntityIcon.classes}
          columns={claimableSessionColumns}
          renderCard={(item, actions) => (
            <ClassSessionListCard
              session={item}
              actions={actions}
              allowClaim={isCoach}
              claimingSessionId={claimingSessionId}
              onClaim={(session) => { void claimSession(session as HomeSessionRow) }}
            />
          )}
          queryKey={['coaches', 'home', 'claimable-sessions', customerId, locationId, userId]}
          loadData={async (state: DataTableState<HomeSessionRow>) => {
            const offers = await getMyCoachCoverageRequestsRequest()
            const sessions = offers
              .filter((offer) => offer.kind === 'COVER_REQUEST' || offer.kind === 'UNASSIGNED')
              .map((offer: CoachCoverageRequest) => ({ ...offer.session, canClaim: true }))
              .filter((item) => item.status === 'SCHEDULED' && new Date(item.startTime).getTime() >= Date.now())
            return toTableResult(sessions as HomeSessionRow[], state)
          }}
          tableKey="home.coach-claimable-sessions"
          getRowCommands={(item) => item.canClaim && !item.coachId && !item.coachName
            ? [{ label: 'Claim session', onClick: () => { void claimSession(item) } }]
            : []}
          emptyMessage="No sessions are currently available to claim."
          loadingMessage="Loading sessions to claim…"
          errorMessage="Could not load sessions to claim."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}

      {showCoachModules && canViewBookings ? (
        <RelatedEntityModule<HomeBookingRow>
          id={`${MODULE_ANCHOR_PREFIX}-last-bookings`}
          title="Last bookings"
          icon={EntityIcon.classes}
          columns={bookingColumns}
          renderCard={(booking, actions, grouped) => <BookingListCard booking={booking} actions={actions} grouped={grouped} />}
          getCardGroupKey={(booking) => bookingCreatedDateKey(booking.createdAt)}
          sortCardGroups={(left, right) => right.localeCompare(left)}
          sortCardGroupItems={(left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()}
          renderCardGroup={(dateKey, items) => <BookingCardDayGroup dateKey={dateKey} count={items.length}>
            {items.map((item) => <div key={item.key}>{item.content}</div>)}
          </BookingCardDayGroup>}
          queryKey={[...bookingsQueryKeys.all, 'home', 'coach', customerId, locationId, userId]}
          viewAllTo={bookingListUrl}
          viewAllMinCount={0}
          loadData={async (state: DataTableState<HomeBookingRow>) => {
            const filters = {
              ...(customerId ? { customerId: [customerId] } : {}),
              ...(locationId ? { locationId: [locationId] } : {}),
              coachId: [userId],
            }
            const result = await getBookingsRequest(state as DataTableState<Booking>, filters)
            return { ...result, items: result.items as HomeBookingRow[] }
          }}
          tableKey="home.coach-last-bookings"
          emptyMessage="No bookings for your assigned sessions."
          loadingMessage="Loading recent bookings…"
          errorMessage="Could not load recent bookings."
          pageSize={5}
          refetchOnMount="always"
        />
      ) : null}
    </DetailPageLayout>
  )
}
