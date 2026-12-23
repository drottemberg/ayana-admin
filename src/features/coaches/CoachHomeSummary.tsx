import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getMyCoachHomeSummary } from '@/features/coach-payroll/api'
import { PageSurface } from '@/components/app/PageSurface'

const currentPeriod = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` }
const priorPeriod = (period: string) => { const [year, month] = period.split('-').map(Number); const date = new Date(year, month - 2, 1); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` }

export function CoachHomeSummary({ customerId, onRequestCover }: { customerId: string; onRequestCover: (id: string) => void }) {
  const [period, setPeriod] = useState(currentPeriod)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer) }, [])
  const query = useQuery({ queryKey: ['coach-payroll', 'home', customerId, period], queryFn: () => getMyCoachHomeSummary(customerId, period), refetchInterval: 60_000 })
  const prior = useQuery({ queryKey: ['coach-payroll', 'home', customerId, priorPeriod(period)], queryFn: () => getMyCoachHomeSummary(customerId, priorPeriod(period)) })
  const data = query.data
  const currentClass = data?.nextClass && new Date(data.nextClass.startTime).getTime() <= now && now < new Date(data.nextClass.endTime).getTime()
  const difference = data && prior.data && prior.data.earnings > 0 ? Math.round((data.earnings / prior.data.earnings - 1) * 100) : null
  const earnings = data ? new Intl.NumberFormat(undefined, { style: 'currency', currency: /^[A-Z]{3}$/.test(data.currency) ? data.currency : 'EUR', maximumFractionDigits: 0 }).format(data.earnings) : '—'
  return <PageSurface id="module-summary-report" className="space-y-4">
    <div className="flex justify-end"><label className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">Period <select aria-label="Summary period" className="bg-transparent font-semibold" value={period} onChange={(event) => setPeriod(event.target.value)}><option value={currentPeriod()}>This month</option><option value={priorPeriod(currentPeriod())}>Last month</option></select></label></div>
    {query.isError && <p role="alert" className="text-destructive">Could not load your coaching summary.</p>}
    <div className="grid gap-4 rounded-[2rem] bg-[#291711] p-5 text-white md:grid-cols-2 md:p-7">
      <div><p className="text-white/70">My earnings · {new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(`${period}-01`))}</p><p className="mt-1 text-5xl font-bold">{query.isLoading ? '…' : earnings}</p>{difference !== null && <span className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold ${difference >= 0 ? 'bg-emerald-900/70 text-emerald-200' : 'bg-red-900/70 text-red-200'}`}>{difference > 0 ? '+' : ''}{difference}% vs previous month</span>}{data?.unpricedSessionCount ? <p className="mt-2 text-sm text-amber-200">{data.unpricedSessionCount} sessions awaiting a calculated amount</p> : null}<div className="mt-3"><Link className="font-semibold text-[#ffab8c] hover:underline" to={`/coach-payroll/me?period=${period}`}>See details ›</Link></div></div>
      <div className="rounded-3xl bg-white/10 p-4"><p className="text-white/70">{currentClass ? 'Current class' : 'Next class'}</p>{data?.nextClass ? <><Link className="mt-1 block text-2xl font-bold hover:underline" to={`/class-sessions/${encodeURIComponent(data.nextClass.id)}`}>{data.nextClass.name}</Link><p className="mt-2 text-white/80">{new Date(data.nextClass.startTime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {data.nextClass.locationName} · {data.nextClass.bookedCount} / {data.nextClass.capacity} booked</p><div className="mt-4 flex flex-wrap gap-2"><Link className="rounded-full bg-white/15 px-4 py-2 font-semibold" to={`/class-sessions/${encodeURIComponent(data.nextClass.id)}`}>Attendance</Link><button className="rounded-full border border-white/50 px-4 py-2 font-semibold" onClick={() => onRequestCover(data.nextClass!.id)}>Request cover</button></div></> : <p className="mt-2">No upcoming class.</p>}</div>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">{([['Sessions taught', data?.sessionsTaught ?? '—'], ['Average occupancy', data ? `${data.occupancy}%` : '—'], ['Attendees', data?.attendees ?? '—']] as const).map(([label, value]) => <div key={label} className="rounded-2xl border bg-card p-5"><p className="text-sm text-muted-foreground">{label}</p><strong className="text-3xl">{value}</strong>{label === 'Average occupancy' && data && <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-[#a83920]" style={{ width: `${Math.min(data.occupancy, 100)}%` }} /></div>}</div>)}</div>
  </PageSurface>
}
