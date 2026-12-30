import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import NiceModal from '@ebay/nice-modal-react'
import { HugeiconsIcon } from '@hugeicons/react'
import ArrowLeft01Icon from '@hugeicons/core-free-icons/ArrowLeft01Icon'
import ArrowRight01Icon from '@hugeicons/core-free-icons/ArrowRight01Icon'
import Refresh01Icon from '@hugeicons/core-free-icons/Refresh01Icon'
import FilterHorizontalIcon from '@hugeicons/core-free-icons/FilterHorizontalIcon'
import MoreHorizontalIcon from '@hugeicons/core-free-icons/MoreHorizontalIcon'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { DropdownActionsMenu } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PageHeader, createPageHeaderAction } from '@/components/ui/page-header'
import { ClassSessionCreateDrawer } from '@/features/classes/ClassSessionCreateDrawer'
import { ClassSessionEditDrawer } from '@/features/classes/ClassSessionEditDrawer'
import { CancelSessionConfirmation } from '@/features/classes/CancelSessionConfirmation'
import { EmailSessionParticipantsDialog } from '@/features/classes/EmailSessionParticipantsDialog'
import { deleteClassSessionWithConfirmation } from '@/features/classes/delete-class-session'
import { cancelClassSessionRequest, getClassSessionsRequest, reactivateClassSessionRequest, resumeClassSessionRequest, withdrawSessionCoachRequest } from '@/features/classes/api'
import { classSessionsQueryKeys } from '@/features/classes/query-keys'
import { releaseCoachSessionRequest } from '@/features/coaches/api'
import { claimCoachSession } from '@/features/coaches/claim-coach-session'
import { useConnect } from '@/features/app/use-connect'
import { getAppMode } from '@/features/app/app-mode'
import type { ClassSession } from '@/types/class-type'
import { CustomerRole } from '@/types/membership'
import type { DataTableState } from '@/components/data-table'
import { Modals } from '@/providers/modal'

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const START_HOUR = 6
const END_HOUR = 22
const HOUR_HEIGHT = 62
const COURSE_COLORS = [
  ['#a63d22', '#fae8e1'], ['#476ed1', '#e9efff'], ['#279568', '#e6f5eb'],
  ['#9a58a8', '#f4eafa'], ['#b77816', '#fff1d8'], ['#247f99', '#e5f4f8'],
  ['#bc517b', '#fceaf1'], ['#658a34', '#eef5df'], ['#7a65b5', '#eeeafb'],
  ['#b45f3d', '#fbede5'],
] as const

function courseColors(classTypeId: string): CSSProperties {
  let hash = 0
  for (const char of classTypeId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const [color, background] = COURSE_COLORS[hash % COURSE_COLORS.length]
  return { '--course-color': color, '--course-background': background } as CSSProperties
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseDate(value: string) {
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

function mondayOf(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7))
  return result
}

function addDays(date: Date, count: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

function localParts(session: ClassSession) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: session.timezone || undefined,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(session.startTime))
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    day: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
    time: `${values.hour}:${values.minute}`,
  }
}

function currentTimeParts(now: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    day: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
    label: `${values.hour}:${values.minute}`,
  }
}

function sessionUrl(session: ClassSession, returnTo: string) {
  const params = new URLSearchParams({
    locationId: session.locationId ?? session.organizationId,
    returnTo,
  })
  return `/class-sessions/${encodeURIComponent(session.id)}?${params.toString()}`
}

type SessionMenuState = { session: ClassSession; x: number; y: number }
type PlanningFilters = { locationId: string; coachIds: string[]; classTypeIds: string[]; statuses: string[] }
const PLANNING_FILTER_PARAMS = ['filterLocationId', 'filterCoachId', 'filterClassTypeId', 'filterStatus'] as const

function readPlanningFilters(params: URLSearchParams): PlanningFilters {
  return {
    locationId: params.get('filterLocationId') ?? '',
    coachIds: params.getAll('filterCoachId'),
    classTypeIds: params.getAll('filterClassTypeId'),
    statuses: params.getAll('filterStatus'),
  }
}

function writePlanningFilters(params: URLSearchParams, filters: PlanningFilters) {
  for (const key of PLANNING_FILTER_PARAMS) params.delete(key)
  if (filters.locationId) params.set('filterLocationId', filters.locationId)
  for (const value of filters.coachIds) params.append('filterCoachId', value)
  for (const value of filters.classTypeIds) params.append('filterClassTypeId', value)
  for (const value of filters.statuses) params.append('filterStatus', value)
}

function WeekSessionCard({ session, compact = false, mobile = false, onClick, onOpenMenu }: { session: ClassSession; compact?: boolean; mobile?: boolean; onClick: () => void; onOpenMenu: (session: ClassSession, x: number, y: number) => void }) {
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressStart = useRef<{ x: number; y: number } | null>(null)
  const suppressClick = useRef(false)
  const clearPress = () => { if (pressTimer.current) clearTimeout(pressTimer.current); pressTimer.current = null; pressStart.current = null }
  useEffect(() => clearPress, [])
  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse') return
    clearPress()
    const x = event.clientX; const y = event.clientY
    pressStart.current = { x, y }
    pressTimer.current = setTimeout(() => { pressTimer.current = null; suppressClick.current = true; onOpenMenu(session, x, y) }, 550)
  }
  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (pressStart.current && Math.hypot(event.clientX - pressStart.current.x, event.clientY - pressStart.current.y) > 10) clearPress()
  }
  const handleContextMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    clearPress()
    suppressClick.current = true
    onOpenMenu(session, event.clientX, event.clientY)
  }
  const booked = Math.max(0, session.bookedCount - (session.pendingApprovalCount ?? 0))
  const noCoach = !session.coachId && !session.coachName && session.status === 'SCHEDULED'
  const inactive = session.status === 'CANCELLED' || session.status === 'PAUSED'
  const parts = localParts(session)
  const duration = Math.max(0, Math.round((new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000))
  return <button type="button" className={`week-session-card ${inactive ? 'is-inactive' : ''} ${noCoach ? 'is-unassigned' : ''} ${compact ? 'is-compact' : ''}`} style={courseColors(session.classTypeId)} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={clearPress} onPointerCancel={clearPress} onContextMenu={handleContextMenu} onClick={() => { if (suppressClick.current) { suppressClick.current = false; return }; onClick() }} title={`${parts.time} ${session.className ?? 'Class session'} · ${booked}/${session.capacity}`}>
    <span className="week-session-card-top"><strong>{parts.time}</strong><span className={booked >= session.capacity && session.capacity > 0 ? 'is-full' : ''}>{booked}/{session.capacity}</span></span>
    <span className="week-session-card-name">{session.className ?? 'Class session'}</span>
    {mobile ? <span className="week-session-card-details">{duration} min{session.locationName ? ` · ${session.locationName}` : ''}</span> : null}
    {!compact ? <span className="week-session-card-meta">{inactive ? session.status === 'CANCELLED' ? 'Cancelled' : 'Paused' : noCoach ? 'No coach · cover needed' : session.coachName}</span> : null}
  </button>
}

function CalendarDay({ sessions, startHour, endHour, currentMinutes, onOpen, onOpenMenu, canClaim, onClaim }: { sessions: ClassSession[]; startHour: number; endHour: number; currentMinutes?: number; onOpen: (session: ClassSession) => void; onOpenMenu: (session: ClassSession, x: number, y: number) => void; canClaim: (session: ClassSession) => boolean; onClaim: (session: ClassSession) => void }) {
  const positioned = useMemo(() => {
    const ordered = [...sessions].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    const clusters: Array<Array<{ session: ClassSession; start: number; end: number; lane: number }>> = []
    let cluster: typeof clusters[number] = []
    let clusterEnd = 0
    let laneEnds: number[] = []
    for (const session of ordered) {
      const start = localParts(session).minutes
      const duration = Math.max(20, (new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000)
      const end = start + duration
      if (cluster.length && start >= clusterEnd) {
        clusters.push(cluster)
        cluster = []
        laneEnds = []
      }
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = end
      cluster.push({ session, start, end, lane })
      clusterEnd = Math.max(clusterEnd, end)
    }
    if (cluster.length) clusters.push(cluster)
    return clusters.flatMap((entries) => {
      const lanes = Math.max(...entries.map((entry) => entry.lane)) + 1
      return entries.map((entry) => ({ ...entry, lanes }))
    })
  }, [sessions])

  return <div className="week-calendar-day" style={{ height: (endHour - startHour) * HOUR_HEIGHT }}>
    {positioned.map(({ session, start, end, lane, lanes }) => {
      const top = Math.max(0, (start - startHour * 60) / 60 * HOUR_HEIGHT)
      const height = Math.max(24, Math.min((end - start) / 60 * HOUR_HEIGHT - 2, (endHour - startHour) * HOUR_HEIGHT - top))
      return <div key={session.id} className="week-calendar-event" style={{ top, height, left: `${lane * 100 / lanes}%`, width: `${100 / lanes}%` }}>
        <WeekSessionCard session={session} compact={height < 44 || lanes > 1} onClick={() => onOpen(session)} onOpenMenu={onOpenMenu} />
        {canClaim(session) ? <button type="button" className="week-session-claim" onClick={() => onClaim(session)}>Claim</button> : null}
      </div>
    })}
    {currentMinutes !== undefined && currentMinutes >= startHour * 60 && currentMinutes <= endHour * 60 ? <div className="week-calendar-now" style={{ top: (currentMinutes - startHour * 60) / 60 * HOUR_HEIGHT }} aria-label="Current time" /> : null}
  </div>
}

export function ClassSessionsWeekPage({ mode = 'week' }: { mode?: 'day' | 'week' }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { session } = useConnect()
  const [params, setParams] = useSearchParams()
  const [createOpen, setCreateOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const [weekPickerOpen, setWeekPickerOpen] = useState(false)
  const [editingSession, setEditingSession] = useState<ClassSession | null>(null)
  const [sessionMenu, setSessionMenu] = useState<SessionMenuState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const cancellationMessageRef = useRef<HTMLTextAreaElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [stickyOffsets, setStickyOffsets] = useState({ header: 0, calendar: 0 })
  const currentCustomerId = session?.currentOrganization?.id
  const isAdmin = getAppMode() === 'admin'
  const [claimingSessionId, setClaimingSessionId] = useState<string | null>(null)
  useEffect(() => {
    if (!sessionMenu) return
    const closeOnPointer = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setSessionMenu(null) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSessionMenu(null) }
    document.addEventListener('pointerdown', closeOnPointer)
    document.addEventListener('keydown', closeOnEscape)
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => { document.removeEventListener('pointerdown', closeOnPointer); document.removeEventListener('keydown', closeOnEscape) }
  }, [sessionMenu])
  const dayDate = parseDate(params.get('day') ?? '') ?? new Date()
  const weekStart = mondayOf(mode === 'day' ? dayDate : parseDate(params.get('week') ?? '') ?? new Date())
  const weekKey = dateKey(weekStart)
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const [selectedDay, setSelectedDay] = useState(() => {
    const dayFromUrl = parseDate(params.get('day') ?? '')
    if (dayFromUrl && dateKey(mondayOf(dayFromUrl)) === weekKey) return (dayFromUrl.getDay() + 6) % 7
    const today = new Date()
    return dateKey(mondayOf(today)) === weekKey ? (today.getDay() + 6) % 7 : 0
  })
  const selectedDayIndex = mode === 'day' ? (dayDate.getDay() + 6) % 7 : selectedDay
  const filters = readPlanningFilters(params)
  const restoredFilterScope = useRef<string | null>(null)
  useEffect(() => {
    if (!session) return
    const storageKey = `ayana.class-sessions.filters.${isAdmin ? 'admin' : currentCustomerId ?? 'customer'}`
    if (restoredFilterScope.current !== storageKey) {
      restoredFilterScope.current = storageKey
      if (!PLANNING_FILTER_PARAMS.some((key) => params.has(key))) {
        try {
          const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as PlanningFilters | null
          if (saved && (saved.locationId || saved.coachIds?.length || saved.classTypeIds?.length || saved.statuses?.length)) {
            const next = new URLSearchParams(params)
            writePlanningFilters(next, {
              locationId: saved.locationId ?? '',
              coachIds: saved.coachIds ?? [],
              classTypeIds: saved.classTypeIds ?? [],
              statuses: saved.statuses ?? [],
            })
            setParams(next, { replace: true })
            return
          }
        } catch { /* Ignore unavailable or outdated browser storage. */ }
      }
    }
    try { localStorage.setItem(storageKey, JSON.stringify(filters)) } catch { /* URL remains the source of truth. */ }
  }, [session, isAdmin, currentCustomerId, params, setParams])
  const setFilters = (update: PlanningFilters | ((current: PlanningFilters) => PlanningFilters)) => {
    const next = new URLSearchParams(params)
    writePlanningFilters(next, typeof update === 'function' ? update(filters) : update)
    setParams(next, { replace: true })
  }
  const hasFilters = Boolean(filters.locationId || filters.coachIds.length || filters.classTypeIds.length || filters.statuses.length)
  const fetchWeekSessions = async (serverFilters: DataTableState<ClassSession>['filters'] = {}) => {
    const from = addDays(weekStart, -1).toISOString()
    const to = addDays(weekStart, 8).toISOString()
    const items: ClassSession[] = []
    let pageCount = 1
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const state: DataTableState<ClassSession> = {
        pagination: { pageIndex, pageSize: 250 },
        sorting: [{ id: 'startTime', desc: false }],
        search: '', filters: serverFilters,
      }
      const result = await getClassSessionsRequest(state, {
        ...(!isAdmin && currentCustomerId ? { customerId: currentCustomerId } : {}), from, to,
      })
      items.push(...result.items)
      pageCount = result.pageCount
    }
    const keys = new Set(days.map(dateKey))
    return [...new Map(items.map((item) => [item.id, item])).values()]
      .filter((item) => keys.has(localParts(item).day))
  }
  const query = useQuery({
    queryKey: [...classSessionsQueryKeys.all, 'week', weekKey, currentCustomerId, isAdmin],
    enabled: Boolean(session),
    queryFn: () => fetchWeekSessions(),
  })
  const filteredQuery = useQuery({
    queryKey: [...classSessionsQueryKeys.all, 'week-filtered', weekKey, currentCustomerId, isAdmin, filters],
    enabled: Boolean(session) && hasFilters,
    queryFn: () => fetchWeekSessions({
      ...(filters.locationId ? { locationId: [filters.locationId] } : {}),
      ...(filters.coachIds.length ? { coachId: filters.coachIds } : {}),
      ...(filters.classTypeIds.length ? { classTypeId: filters.classTypeIds } : {}),
      ...(filters.statuses.length ? { status: filters.statuses } : {}),
    }),
  })
  const activeQuery = hasFilters ? filteredQuery : query
  const allSessions = query.data ?? []
  useLayoutEffect(() => {
    const header = document.querySelector<HTMLElement>('.week-planning-page-header')
    const toolbar = toolbarRef.current
    const update = () => {
      const headerOffset = header ? header.getBoundingClientRect().height + (Number.parseFloat(window.getComputedStyle(header).top) || 0) : 0
      const calendarOffset = headerOffset + (toolbar?.getBoundingClientRect().height ?? 0)
      setStickyOffsets((previous) => previous.header === headerOffset && previous.calendar === calendarOffset ? previous : { header: headerOffset, calendar: calendarOffset })
    }
    update()
    const observer = new ResizeObserver(update)
    if (header) observer.observe(header)
    if (toolbar) observer.observe(toolbar)
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); window.removeEventListener('resize', update) }
  }, [])
  const options = useMemo(() => ({
    locationId: [...new Map(allSessions.filter((item) => item.locationId && item.locationName).map((item) => [item.locationId!, item.locationName!])).entries()],
    coachId: [['__no_coach__', 'No coach'], ...new Map(allSessions.filter((item) => item.coachId && item.coachName).map((item) => [item.coachId!, item.coachName!])).entries()],
    classTypeId: [...new Map(allSessions.filter((item) => item.classTypeId).map((item) => [item.classTypeId, item.className ?? item.classTypeId])).entries()],
  }), [allSessions])
  const visible = activeQuery.data ?? []
  const courseLegend = [...new Map(visible.map((item) => [item.classTypeId, item.className ?? item.classTypeId])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
  const byDay = days.map((date) => visible.filter((item) => localParts(item).day === dateKey(date)))
  const currentTime = currentTimeParts(now, visible[0]?.timezone)
  const selectedIsToday = dateKey(days[selectedDayIndex]) === currentTime.day
  const selectedSessions = [...byDay[selectedDayIndex]].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const currentTimeInsertIndex = selectedSessions.findIndex((item) => localParts(item).minutes > currentTime.minutes)
  const nowMarker = selectedIsToday ? <div className="week-mobile-now" role="note"><span>Now · {currentTime.label}</span></div> : null
  const startHour = visible.length ? Math.max(0, Math.min(START_HOUR, Math.min(...visible.map((item) => Math.floor(localParts(item).minutes / 60))))) : START_HOUR
  const endHour = visible.length ? Math.min(24, Math.max(END_HOUR, Math.max(...visible.map((item) => Math.ceil((localParts(item).minutes + (new Date(item.endTime).getTime() - new Date(item.startTime).getTime()) / 60000) / 60))))) : END_HOUR
  const weekLabel = `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(days[0])} – ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(days[6])}`

  const updateWeek = (date: Date) => {
    const next = new URLSearchParams(params)
    next.set('week', dateKey(mondayOf(date)))
    next.set('day', dateKey(date))
    next.set('view', 'week')
    setParams(next)
    setSelectedDay((date.getDay() + 6) % 7)
  }
  const selectWeekDay = (date: Date) => {
    const next = new URLSearchParams(params)
    next.set('day', dateKey(date))
    setParams(next)
    setSelectedDay((date.getDay() + 6) % 7)
  }
  const updateDay = (date: Date) => {
    const next = new URLSearchParams(params)
    next.set('day', dateKey(date))
    next.set('view', 'day')
    setParams(next)
  }
  const openSession = (item: ClassSession) => {
    const returnParams = new URLSearchParams(params)
    returnParams.set('day', dateKey(days[selectedDayIndex]))
    returnParams.set('view', mode)
    navigate(sessionUrl(item, `/class-sessions?${returnParams.toString()}`))
  }
  const openSessionMenu = (item: ClassSession, x: number, y: number) => setSessionMenu({ session: item, x, y })
  const canClaimSession = (item: ClassSession) => !isAdmin
    && session?.user.customerMemberships.some((membership) => membership.customerId === item.customerId && membership.role === CustomerRole.INSTRUCTOR) === true
    && item.canClaim === true && !item.coachId && !item.coachName
    && item.status === 'SCHEDULED' && new Date(item.startTime).getTime() > Date.now()
  const claimSession = (item: ClassSession) => { if (!claimingSessionId) void claimCoachSession(item, queryClient, setClaimingSessionId) }
  const menuActions = sessionMenu ? (() => {
    const item = sessionMenu.session
    const locationId = item.locationId ?? item.organizationId
    const isFuture = new Date(item.startTime).getTime() > Date.now()
    const canEdit = Boolean(session?.permissions.classSessions?.edit)
    const canDelete = Boolean(session?.permissions.classSessions?.delete)
    const membership = session?.user.customerMemberships.find((entry) => entry.customerId === item.customerId)
    const locationRole = membership?.locations?.find((entry) => entry.locationId === locationId)?.role ?? membership?.role
    const isAssignedInstructor = !isAdmin && membership?.role === CustomerRole.INSTRUCTOR && item.coachId === session?.user.id
    const canWithdrawCoach = !isAdmin && canEdit
      && (locationRole === CustomerRole.OWNER || locationRole === CustomerRole.ADMIN || locationRole === CustomerRole.MANAGER)
    const actions: Array<{ label: string; destructive?: boolean; run: () => void | Promise<void> }> = [
      { label: 'View session', run: () => openSession(item) },
    ]
    if (canClaimSession(item)) actions.push({ label: 'Claim session', run: () => claimSession(item) })
    if (isAssignedInstructor && item.status === 'SCHEDULED' && isFuture) actions.push({ label: 'Request cover', run: async () => {
      if (!await Modals.confirm({ operation: 'request cover for this session' })) return
      try {
        await releaseCoachSessionRequest(item.id)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: ['coaches'] }),
        ])
        toast.success('Other qualified coaches have been notified to claim this session.')
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not request a cover.') }
    } })
    if (canWithdrawCoach && item.coachId && item.status === 'SCHEDULED' && isFuture) actions.push({ label: 'Withdraw coach', run: async () => {
      if (!await Modals.confirm({ operation: 'withdraw the coach and request a cover for this session' })) return
      try {
        await withdrawSessionCoachRequest(item.id, locationId)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: ['coaches'] }),
        ])
        toast.success('The coach was withdrawn and qualified coaches were notified to cover this session.')
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not withdraw the coach.') }
    } })
    if (canEdit) actions.push({ label: 'Email confirmed participants…', run: () => { void NiceModal.show(EmailSessionParticipantsDialog, { sessionId: item.id, locationId, sessionName: item.className ?? 'Class session' }) } })
    if (canEdit && (item.status === 'SCHEDULED' || item.status === 'COMPLETED')) actions.push({ label: 'Edit session', run: () => setEditingSession(item) })
    if (canDelete && (item.status === 'SCHEDULED' || item.status === 'PAUSED')) actions.push({ label: 'Cancel session', destructive: true, run: async () => {
      let cancellationMessage = ''
      const confirmed = await Modals.confirm({
        title: 'Cancel this class session?',
        content: <CancelSessionConfirmation messageRef={cancellationMessageRef} />,
        okText: 'Cancel session', cancelText: 'Keep session', okButtonProps: { variant: 'destructive' },
        onOk: () => { cancellationMessage = cancellationMessageRef.current?.value.trim() ?? '' },
      })
      if (!confirmed) return
      try {
        const result = await cancelClassSessionRequest(item.id, locationId, cancellationMessage)
        await queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all })
        toast.success(`Session cancelled. ${result.bookingCount} booking(s) cancelled; ${result.creditsReturned} credit(s) returned.`)
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not cancel the class session.') }
    } })
    if (canDelete && item.status !== 'DELETED' && item.status !== 'COMPLETED' && isFuture) actions.push({ label: 'Delete session', destructive: true, run: async () => {
      try { await deleteClassSessionWithConfirmation(item, locationId, queryClient) }
      catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete the class session.') }
    } })
    if (canEdit && item.status === 'CANCELLED' && isFuture) actions.push({ label: 'Reactivate session', run: async () => {
      if (!await Modals.confirm({ operation: 'reactivate this class session' })) return
      try {
        await reactivateClassSessionRequest(item.id, locationId)
        await queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all })
        toast.success('Session reactivated. Previous bookings remain cancelled.')
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not reactivate the session.') }
    } })
    if (canEdit && item.status === 'PAUSED') actions.push({ label: 'Resume session', run: async () => {
      try {
        await resumeClassSessionRequest(item.id, locationId)
        await queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all })
        toast.success('Session resumed. It will stay active through its schedule pause window.')
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not resume the session.') }
    } })
    return actions
  })() : []
  const setLocationFilter = (value: string) => setFilters((current) => ({ ...current, locationId: value }))
  const toggleMultiFilter = (key: 'coachIds' | 'classTypeIds' | 'statuses', value: string, checked: boolean) => setFilters((current) => ({
    ...current,
    [key]: checked ? [...current[key], value] : current[key].filter((selected) => selected !== value),
  }))
  const filterControl = (key: 'coachIds' | 'classTypeIds' | 'statuses', label: string, values: string[][]) => <DropdownActionsMenu
    key={key}
    items={values.map(([value, name]) => ({ type: 'checkbox' as const, label: name, checked: filters[key].includes(value), onCheckedChange: (checked: boolean) => toggleMultiFilter(key, value, checked) }))}
    align="start"
    contentClassName="min-w-44 max-h-80"
    showChevron
    triggerRender={<Button type="button" variant="outline" className={`week-planning-filter h-9 ${filters[key].length ? 'is-active' : ''}`} />}
  >{label}{filters[key].length ? ` · ${filters[key].length}` : ''}</DropdownActionsMenu>

  return <>
    <PageHeader
      title="Class sessions"
      subtitle="Review scheduled classes, capacity, and bookings."
      className="week-planning-page-header"
      bodyClassName="!pt-3 !pb-1 md:!pt-4 md:!pb-2"
      commands={<div className="week-planning-view-switch" aria-label="Planning view">
        <Button type="button" size="sm" variant="ghost" aria-current={mode === 'day' ? 'page' : undefined} onClick={() => { if (mode === 'week') updateDay(days[selectedDayIndex]) }}>Day</Button>
        <Button type="button" size="sm" variant="ghost" aria-current={mode === 'week' ? 'page' : undefined} onClick={() => { if (mode === 'day') updateWeek(dayDate) }}>Week</Button>
      </div>}
      primaryAction={session?.permissions.classSessions?.create ? createPageHeaderAction('Add session', () => setCreateOpen(true)) : undefined}
    />
    <section className={`week-planning-page ${mode === 'day' ? 'is-day' : ''}`} style={{ '--week-header-offset': `${stickyOffsets.header}px`, '--week-calendar-offset': `${stickyOffsets.calendar}px` } as CSSProperties}>
      <div className="week-planning-toolbar" ref={toolbarRef}>
        <div className="week-planning-filters">
          <span className="week-planning-filter-label"><HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} /><span>Filter by:</span></span>
          <DropdownActionsMenu
            items={options.locationId.map(([value, name]) => ({ type: 'checkbox' as const, label: name, checked: filters.locationId === value, onCheckedChange: (checked: boolean) => setLocationFilter(checked ? value : '') }))}
            align="start" contentClassName="min-w-44 max-h-80" showChevron
            triggerRender={<Button type="button" variant="outline" className={`week-planning-filter h-9 ${filters.locationId ? 'is-active' : ''}`} />}
          >Location{filters.locationId ? ' · 1' : ''}</DropdownActionsMenu>
          {filterControl('coachIds', 'Coach', options.coachId)}
          {filterControl('classTypeIds', 'Class', options.classTypeId)}
          {filterControl('statuses', 'Status', ['SCHEDULED', 'PAUSED', 'CANCELLED', 'COMPLETED'].map((value) => [value, value]))}
          {(filters.locationId || filters.coachIds.length || filters.classTypeIds.length || filters.statuses.length) ? <Button type="button" size="icon" variant="ghost" aria-label="Clear filters" title="Clear filters" onClick={() => setFilters({ locationId: '', coachIds: [], classTypeIds: [], statuses: [] })}><HugeiconsIcon icon={Refresh01Icon} /></Button> : null}
        </div>
        <div className="week-planning-navigation">
          <Button type="button" size="sm" variant="outline" onClick={() => mode === 'day' ? updateDay(new Date()) : updateWeek(new Date())}>Today</Button>
          <div className="week-planning-date-controls">
            <Button type="button" size="icon" variant="outline" aria-label="Previous week" title="Previous week" onClick={() => mode === 'day' ? updateDay(addDays(dayDate, -7)) : updateWeek(addDays(weekStart, -7))}><HugeiconsIcon icon={ArrowLeft01Icon} /></Button>
            <Popover open={weekPickerOpen} onOpenChange={setWeekPickerOpen}>
              <PopoverTrigger render={<Button type="button" size="sm" variant="outline" className="week-planning-date-trigger" aria-label={mode === 'day' ? 'Choose day' : 'Choose week'} />}>{weekLabel}</PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="center">
                <Calendar mode="single" selected={mode === 'day' ? dayDate : days[selectedDayIndex]} defaultMonth={mode === 'day' ? dayDate : weekStart} onSelect={(date) => { if (!date) return; if (mode === 'day') updateDay(date); else updateWeek(date); setWeekPickerOpen(false) }} />
              </PopoverContent>
            </Popover>
            <Button type="button" size="icon" variant="outline" aria-label="Next week" title="Next week" onClick={() => mode === 'day' ? updateDay(addDays(dayDate, 7)) : updateWeek(addDays(weekStart, 7))}><HugeiconsIcon icon={ArrowRight01Icon} /></Button>
          </div>
        </div>
      </div>
      {activeQuery.isPending ? <p className="week-planning-message">Loading the week…</p> : null}
      {activeQuery.isError ? <p className="week-planning-message" role="alert">Could not load class sessions. <Button type="button" variant="outline" size="sm" onClick={() => void activeQuery.refetch()}>Retry</Button></p> : null}
      {activeQuery.data ? <>
        <div className="week-planning-legend" aria-label="Course colors">
          {courseLegend.map(([id, name]) => <span key={id} style={courseColors(id)}><i />{name}</span>)}
          {visible.some((item) => !item.coachId && !item.coachName && item.status === 'SCHEDULED') ? <span className="week-planning-legend-unassigned"><i />No coach</span> : null}
        </div>
        {mode === 'week' ? <div className="week-planning-desktop">
          <div className="week-calendar-head"><div className="week-calendar-corner" />{days.map((date, index) => <div className={`week-calendar-head-day ${dateKey(date) === dateKey(new Date()) ? 'is-today' : ''}`} key={dateKey(date)}><strong>{WEEK_DAYS[index]} {date.getDate()}</strong><span>{byDay[index].length} sessions</span></div>)}</div>
          <div className="week-calendar-body"><div className="week-calendar-hours" style={{ height: (endHour - startHour) * HOUR_HEIGHT }}>{Array.from({ length: endHour - startHour }, (_, index) => <span key={index}>{startHour + index}:00</span>)}</div>{byDay.map((items, index) => <CalendarDay key={dateKey(days[index])} sessions={items} startHour={startHour} endHour={endHour} currentMinutes={dateKey(days[index]) === currentTime.day ? currentTime.minutes : undefined} onOpen={openSession} onOpenMenu={openSessionMenu} canClaim={canClaimSession} onClaim={claimSession} />)}</div>
        </div> : null}
        <div className={`week-planning-mobile ${mode === 'day' ? 'is-day' : ''}`}>
          <div className="week-mobile-days">{days.map((date, index) => <button type="button" key={dateKey(date)} className={selectedDayIndex === index ? 'is-selected' : ''} onClick={() => mode === 'day' ? updateDay(date) : selectWeekDay(date)}><span>{WEEK_DAYS[index]}</span><strong>{date.getDate()}</strong><i aria-hidden="true" className={byDay[index].length ? 'has-sessions' : ''} /></button>)}</div>
          <div className="week-mobile-stats"><div><span>Sessions</span><strong>{byDay[selectedDayIndex].length}</strong></div></div>
          <h2>{new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(days[selectedDayIndex])}</h2>
          <div className="week-mobile-list">{selectedSessions.length ? selectedSessions.map((item, index) => <Fragment key={item.id}>{currentTimeInsertIndex === index ? nowMarker : null}<div className={`week-mobile-card-wrap ${canClaimSession(item) ? 'is-claimable' : ''}`}><WeekSessionCard session={item} mobile onClick={() => openSession(item)} onOpenMenu={openSessionMenu} /><button type="button" className="week-mobile-card-menu" aria-label={`Actions for ${item.className ?? 'class session'}`} onClick={(event) => { event.stopPropagation(); openSessionMenu(item, event.clientX, event.clientY) }}><HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} /></button>{canClaimSession(item) ? <button type="button" className="week-mobile-claim" disabled={claimingSessionId === item.id} onClick={() => claimSession(item)}>{claimingSessionId === item.id ? 'Claiming…' : 'Claim'}</button> : null}</div></Fragment>) : <p>No sessions on this day.</p>}{currentTimeInsertIndex < 0 ? nowMarker : null}</div>
        </div>
      </> : null}
    </section>
    {sessionMenu ? createPortal(<div ref={menuRef} role="menu" aria-label={`Actions for ${sessionMenu.session.className ?? 'class session'}`} className="week-session-context-menu" style={{ left: Math.max(8, Math.min(sessionMenu.x, window.innerWidth - 224)), top: Math.max(8, Math.min(sessionMenu.y, window.innerHeight - Math.min(340, menuActions.length * 38 + 12))) }}>
      {menuActions.map((action) => <button key={action.label} type="button" role="menuitem" className={action.destructive ? 'is-destructive' : ''} onClick={() => { setSessionMenu(null); void action.run() }}>{action.label}</button>)}
    </div>, document.body) : null}
    {editingSession ? <ClassSessionEditDrawer session={editingSession} locationId={editingSession.locationId ?? editingSession.organizationId} timeZone={editingSession.timezone} open onOpenChange={(open) => { if (!open) setEditingSession(null) }} /> : null}
    {session?.permissions.classSessions?.create ? <ClassSessionCreateDrawer open={createOpen} onOpenChange={setCreateOpen} initialDate={dateKey(days[selectedDayIndex])} /> : null}
  </>
}
