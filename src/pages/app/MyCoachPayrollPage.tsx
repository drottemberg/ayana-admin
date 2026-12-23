import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { useConnect } from '@/features/app/use-connect'
import { getMyCoachPayroll } from '@/features/coach-payroll/api'
import { PageHeader } from '@/components/ui/page-header'
import { PageSurface } from '@/components/app/PageSurface'

const currentPeriod = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` }
const currency = (amount: number, code: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency: /^[A-Z]{3}$/.test(code) ? code : 'EUR' }).format(amount)
const monthName = (period: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${period}-01T12:00:00Z`))
const shiftMonth = (period: string, offset: number) => { const [year, month] = period.split('-').map(Number); const date = new Date(Date.UTC(year, month - 1 + offset, 1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}` }

export default function MyCoachPayrollPage() {
  const { session } = useConnect()
  const customerId = session?.currentOrganization?.id
  const [params, setParams] = useSearchParams()
  const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('period') || '') ? params.get('period')! : currentPeriod()
  const query = useQuery({ queryKey: ['coach-payroll', 'me', customerId, period], queryFn: () => getMyCoachPayroll(customerId!, period), enabled: Boolean(customerId) })
  const detail = query.data
  const setPeriod = (value: string) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) setParams({ period: value }) }
  return <>
    <header className="bg-background">
      <PageHeader title={detail?.coachName || [session?.user.firstName, session?.user.lastName].filter(Boolean).join(' ') || 'My payroll'} subtitle={`${monthName(period)} · ${detail?.sessions ?? 0} sessions · ${detail?.attendees ?? 0} attendees`} backTo="/" />
      <div className="flex items-center gap-2 px-4 pb-6 md:px-8">
        <button type="button" className="rounded-lg border px-3 py-2 hover:bg-muted" aria-label="Previous month" onClick={() => setPeriod(shiftMonth(period, -1))}>‹</button>
        <input aria-label="Payroll month" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="rounded-lg border bg-background px-3 py-2 font-medium" />
        <button type="button" className="rounded-lg border px-3 py-2 hover:bg-muted" aria-label="Next month" onClick={() => setPeriod(shiftMonth(period, 1))}>›</button>
      </div>
    </header>
    <div className="p-4 md:p-6"><PageSurface className="space-y-5">
      {query.isLoading && <p>Loading payroll…</p>}
      {query.isError && <p role="alert" className="text-destructive">Could not load your payroll.</p>}
      {!query.isLoading && !query.isError && !detail && <p>No payroll for this month.</p>}
      {detail && <div className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Earnings</div><strong className="text-3xl">{currency(detail.approvedAmount ?? detail.calculatedAmount, detail.currency)}</strong></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Sessions</div><strong className="text-3xl">{detail.sessions}</strong></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Status</div><strong className="text-xl">{detail.status}</strong></div>
        </div>
        {detail.unpricedSessionCount > 0 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">{detail.unpricedSessionCount} sessions have no calculated amount yet.</p>}
        <section className="rounded-xl border bg-card"><h2 className="border-b p-4 text-lg font-semibold">Session breakdown</h2><div className="divide-y">
          {[...detail.lines.map((line) => ({ ...line, status: 'COMPLETED' })), ...detail.unpricedSessions.map((line) => ({ ...line, attendedCount: null as number | null, amount: null as number | null, currency: detail.currency, status: 'UNPRICED' })), ...detail.cancelledSessions.map((line) => ({ ...line, attendedCount: null as number | null, amount: null as number | null, currency: detail.currency, status: 'CANCELLED' }))]
            .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()).map((line) => <div key={line.sessionId} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"><div><Link className="font-medium text-primary hover:underline" to={`/class-sessions/${encodeURIComponent(line.sessionId)}`}>{line.className}</Link><div className="text-muted-foreground">{new Date(line.startsAt).toLocaleString()} · {line.locationName}</div></div><div>{line.status === 'CANCELLED' ? 'Cancelled' : line.amount == null ? 'Amount pending' : `${line.attendedCount} attended · ${currency(line.amount, line.currency)}`}</div></div>)}
        </div></section>
      </div>}
    </PageSurface></div>
  </>
}
