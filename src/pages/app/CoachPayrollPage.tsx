import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/ui/page-header'
import { PageSurface } from '@/components/app/PageSurface'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { SelectInputAsync } from '@/components/ui/select-input'
import Download01Icon from '@hugeicons/core-free-icons/Download01Icon'
import EyeIcon from '@hugeicons/core-free-icons/EyeIcon'
import Tick02Icon from '@hugeicons/core-free-icons/Tick02Icon'
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon'
import { HugeiconsIcon } from '@hugeicons/react'
import { getCustomersListRequest } from '@/features/customers/api'
import { customersQueryKeys } from '@/features/customers/query-keys'
import { useConnect } from '@/features/app/use-connect'
import { getAppMode } from '@/features/app/app-mode'
import type { Customer } from '@/types/customer'
import {
  approveCoachPayroll, emailCoachPayroll, emailCoachPayrollCorrection, getCoachInvoice, getCoachPayroll, listCoachPayroll,
  payCoachPayroll, payCoachPayrollWithoutInvoice, recalculateCoachPayroll, reconcileCoachInvoice, reopenCoachPayroll, uploadCoachInvoice,
  type PayrollDetail, type PayrollList, type PayrollRow,
} from '@/features/coach-payroll/api'

const euro = (amount: number, currency = 'EUR') => {
  const code = currency === '€' ? 'EUR' : /^[A-Z]{3}$/.test(currency) ? currency : 'EUR'
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: code }).format(amount)
}
const localDate = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const monthName = (period: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${period}-01T12:00:00Z`))
const shiftMonth = (period: string, offset: number) => {
  const [year, month] = period.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + offset, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}
const tag = (row: PayrollRow) => {
  if (row.unpricedSessionCount && row.status === 'OPEN') return { label: `${row.unpricedSessionCount} session(s) without amount`, className: 'bg-amber-100 text-amber-800' }
  if (row.status === 'PAID') return { label: 'Paid', className: 'bg-slate-100 text-slate-700' }
  if (row.status === 'APPROVED') return { label: 'Ready to pay', className: 'bg-emerald-100 text-emerald-800' }
  if (!row.hasInvoice) return { label: 'Awaiting invoice', className: 'bg-stone-100 text-stone-600' }
  if (row.extractionStatus === 'FAILED') return { label: 'Extraction failed', className: 'bg-rose-100 text-rose-800' }
  if (row.extractionStatus !== 'READY') return { label: 'Analyzing invoice', className: 'bg-amber-100 text-amber-800' }
  if (!row.invoiceAnalysis) return { label: 'AI reconciliation needed', className: 'bg-amber-100 text-amber-800' }
  if (row.difference || row.reconciliation.unmatched.length || row.reconciliation.unmatchedSessions.length || row.reconciliation.reviewMatches) return { label: `${row.difference && row.difference > 0 ? '+' : ''}${euro(row.difference || 0, row.currency)} to review`, className: 'bg-orange-100 text-orange-800' }
  return { label: 'Matched', className: 'bg-emerald-100 text-emerald-800' }
}

export default function CoachPayrollPage() {
  const { coachId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { session } = useConnect()
  const isAdmin = getAppMode() === 'admin'
  const org = session?.currentOrganization
  const fixedCustomerId = org?.isCustomer ? org.id : org?.parentId ?? org?.parent?.id ?? ''
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const customerId = isAdmin ? searchParams.get('customerId') || '' : fixedCustomerId
  const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(searchParams.get('period') || '')
    ? searchParams.get('period')!
    : localDate().slice(0, 7)
  const [filter, setFilter] = useState<'all' | 'review' | 'ready' | 'missing'>('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [reference, setReference] = useState('')
  const [paidAt, setPaidAt] = useState(localDate())
  const [showAll, setShowAll] = useState(false)
  const [onlyInvoiced, setOnlyInvoiced] = useState(false)
  const [emailDialogOpen, setEmailDialogOpen] = useState(false)
  const [acceptInvoiceDialogOpen, setAcceptInvoiceDialogOpen] = useState(false)
  const [payWithoutInvoiceDialogOpen, setPayWithoutInvoiceDialogOpen] = useState(false)

  const key = ['coach-payroll', customerId, period, coachId || 'list']
  const query = useQuery<PayrollList | PayrollDetail>({
    queryKey: key,
    queryFn: async () => coachId ? getCoachPayroll(customerId, period, coachId) : listCoachPayroll(customerId, period),
    enabled: Boolean(customerId),
  })
  const data: PayrollList | null = query.data && 'rows' in query.data ? query.data : null
  const detail: PayrollDetail | null = query.data && 'lines' in query.data ? query.data : null
  const matchedSessionIds = new Set(detail?.reconciliation.matches.map((match) => match.sessionId) ?? [])
  const breakdownRows = detail ? [
    ...detail.lines.map((line) => ({ ...line, status: 'COMPLETED', unpriced: false })),
    ...detail.unpricedSessions.map((line) => ({ ...line, status: 'COMPLETED', unpriced: true, attendedCount: null, payBasis: '—', amount: null, currency: detail.currency })),
    ...detail.cancelledSessions.map((line) => ({ ...line, unpriced: false, attendedCount: null, payBasis: '—', amount: null, currency: detail.currency })),
  ].sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()) : []
  const visibleBreakdownRows = onlyInvoiced ? breakdownRows.filter((line) => matchedSessionIds.has(line.sessionId)) : breakdownRows
  const path = (id?: string) => `/coach-payroll${id ? `/${encodeURIComponent(id)}` : ''}?period=${encodeURIComponent(period)}${isAdmin ? `&customerId=${encodeURIComponent(customerId)}` : ''}`
  const changeParam = (name: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    next.set(name, value)
    setSearchParams(next)
  }
  const filtered = useMemo(() => (data?.rows || []).filter((row) => {
    if (filter === 'missing') return !row.hasInvoice
    if (filter === 'ready') return row.status === 'APPROVED'
    if (filter === 'review') return row.status === 'OPEN' && (row.unpricedSessionCount > 0 || row.hasInvoice && (!row.invoiceAnalysis || row.difference !== 0 || row.reconciliation.unmatched.length > 0 || row.reconciliation.unmatchedSessions.length > 0 || row.reconciliation.reviewMatches > 0 || row.extractionStatus === 'FAILED'))
    return true
  }), [data, filter])
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await work(); await query.refetch() }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Action failed.') }
    finally { setBusy(false) }
  }
  const downloadInvoice = async () => {
    if (!coachId) return
    await run(async () => {
      const blob = await getCoachInvoice(customerId, period, coachId)
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = detail?.invoiceFileName || 'invoice'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    })
  }
  const viewInvoice = async () => {
    if (!coachId) return
    const tab = window.open('', '_blank')
    if (!tab) { setError('Allow a new tab to preview the invoice.'); return }
    tab.document.title = 'Opening invoice…'
    setBusy(true); setError('')
    try {
      const blob = await getCoachInvoice(customerId, period, coachId)
      if (/\.xlsx$/i.test(detail?.invoiceFileName || '')) {
        const { showSpreadsheetInvoice } = await import('@/features/coach-payroll/invoice-preview')
        await showSpreadsheetInvoice(blob, tab, detail?.invoiceFileName || 'invoice.xlsx')
        return
      }
      const objectUrl = URL.createObjectURL(blob)
      tab.location.href = objectUrl
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 300_000)
    } catch (caught) {
      tab?.close()
      setError(caught instanceof Error ? caught.message : 'Could not open invoice.')
    } finally { setBusy(false) }
  }
  const exportCsv = () => {
    if (!data) return
    const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const content = [
      ['Coach', 'Email', 'Sessions', 'Attendees', 'Calculated', 'Invoice', 'Difference', 'Status'].map(cell).join(','),
      ...data.rows.map((row) => [row.coachName, row.email, row.sessions, row.attendees, row.calculatedAmount, row.invoiceAmount, row.difference, row.status].map(cell).join(',')),
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = `coach-payroll-${period}.csv`; link.click()
    URL.revokeObjectURL(url)
  }

  return <>
    <PageHeader title={coachId ? <Link to={`/users/${encodeURIComponent(coachId)}`} className="hover:underline">{detail?.coachName || 'Coach payroll'}</Link> : 'Coach payroll'} subtitle={coachId ? `${monthName(period)} · ${detail?.sessions ?? 0} sessions · ${detail?.attendees ?? 0} attendees` : 'Review session pay, reconcile invoices, and record payments.'} backTo={coachId ? path() : undefined} />
    <div className="p-4 md:p-6"><PageSurface className="space-y-5">
      {isAdmin && <div className="max-w-sm"><SelectInputAsync<Customer>
        label="Customer" placeholder="Select customer" queryKey={customersQueryKeys.all}
        queryFn={(search) => getCustomersListRequest(undefined, search)}
        getOption={(customer) => ({ value: customer.id, label: customer.name })}
        selectedItems={selectedCustomer ? [selectedCustomer] : []}
        value={customerId} onValueChange={(value) => changeParam('customerId', String(value))}
        onSelectedItemsChange={(items) => setSelectedCustomer(items[0] ?? null)}
      /></div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button className="rounded-lg border px-3 py-2 hover:bg-muted" onClick={() => changeParam('period', shiftMonth(period, -1))} aria-label="Previous month">‹</button>
          <input aria-label="Payroll month" type="month" value={period} onChange={(event) => changeParam('period', event.target.value)} className="rounded-lg border bg-background px-3 py-2 font-medium" />
          <button className="rounded-lg border px-3 py-2 hover:bg-muted" onClick={() => changeParam('period', shiftMonth(period, 1))} aria-label="Next month">›</button>
        </div>
        {!coachId && <div className="flex gap-2">{session?.permissions.coaches?.edit && <button disabled={!customerId || busy} onClick={() => void run(() => recalculateCoachPayroll(customerId, period))} className="rounded-lg border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">Recalculate</button>}<button disabled={!data} onClick={exportCsv} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">Export payroll</button></div>}
      </div>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {!customerId && <p className="text-muted-foreground">Select a customer to view coach payroll.</p>}
      {query.isLoading && customerId && <p className="text-muted-foreground">Loading coach payroll…</p>}
      {query.isError && <p className="text-destructive">Could not load coach payroll. {query.error instanceof Error ? query.error.message : ''}</p>}
      {data && <>
        {data.summary.unpricedSessions > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{data.summary.unpricedSessions} completed session(s) have no calculated amount. Recalculate the month; if they remain, check the coach’s remuneration settings. The total below is incomplete.</div>}
        <div className="grid gap-4 rounded-2xl bg-[#291711] p-5 text-white sm:grid-cols-2 lg:grid-cols-4">
          <Metric label={data.summary.unpricedSessions ? 'Calculated so far' : 'Total payroll'} value={euro(data.summary.total, data.rows[0]?.currency)} detail={`Calculated from ${data.rows.reduce((sum, row) => sum + row.sessions - row.unpricedSessionCount, 0)} sessions`} />
          <Metric label="Invoices received" value={`${data.summary.invoicesReceived} / ${data.summary.coaches}`} detail="Coach invoices uploaded" />
          <Metric label="Matched invoices" value={String(data.summary.matched)} detail="Ready for approval" />
          <Metric label="To review" value={String(data.summary.toReview)} detail="Differences or unreadable lines" />
        </div>
        <section className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <h2 className="font-semibold">Coaches · {monthName(period)}</h2>
            <div className="flex flex-wrap gap-1">{([['all', 'All'], ['review', 'To review'], ['ready', 'Ready to pay'], ['missing', 'Missing']] as const).map(([value, label]) => <button key={value} onClick={() => setFilter(value)} className={`rounded-full px-3 py-1 text-xs ${filter === value ? 'bg-[#291711] text-white' : 'border hover:bg-muted'}`}>{label}</button>)}</div>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b text-muted-foreground"><tr><th className="p-3">Coach</th><th className="p-3">Pay model</th><th className="p-3 text-right">Sessions</th><th className="p-3 text-right">Attendees</th><th className="p-3 text-right">Calculated</th><th className="p-3 text-right">Invoice</th><th className="p-3">Reconciliation</th><th className="p-3" /></tr></thead><tbody>
            {filtered.map((row) => <tr key={row.coachId} className="border-b last:border-0 hover:bg-muted/40">
              <td className="p-3 font-medium"><Link className="hover:underline" to={path(row.coachId)}>{row.coachName}</Link></td>
              <td className="p-3">{row.payModel === 'TIERED' ? 'Tiered' : row.payModel === 'FIXED' ? 'Fixed' : row.payModel === 'MIXED' ? 'Mixed' : 'No rate'}</td>
              <td className="p-3 text-right">{row.sessions}</td><td className="p-3 text-right">{row.attendees}</td>
              <td className="p-3 text-right font-semibold">{row.unpricedSessionCount ? `Partial · ${euro(row.approvedAmount ?? row.calculatedAmount, row.currency)}` : euro(row.approvedAmount ?? row.calculatedAmount, row.currency)}</td>
              <td className="p-3 text-right">{row.invoiceAmount == null ? '—' : euro(row.invoiceAmount, row.currency)}</td>
              <td className="p-3"><span className={`inline-block rounded-full px-2 py-1 text-xs ${tag(row).className}`}>{tag(row).label}</span></td>
              <td className="p-3 text-right"><Link to={path(row.coachId)} className="rounded-lg border px-3 py-1.5 hover:bg-muted">View</Link></td>
            </tr>)}
          </tbody></table></div>
          {!filtered.length && <p className="p-8 text-center text-sm text-muted-foreground">{filter === 'all' ? 'No completed sessions with an assigned coach for this month.' : 'No coach payroll matches this filter.'}</p>}
        </section>
      </>}
      {detail && coachId && <>
        {detail.unpricedSessionCount > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{detail.unpricedSessionCount} session(s) have no calculated amount. Recalculate the month and check this coach’s remuneration settings before approval.</div>}
        <div className="flex flex-wrap items-center justify-between gap-2"><Link to={path()} className="text-sm text-primary hover:underline">‹ Coach payroll · {monthName(period)}</Link><div className="flex items-center gap-2"><span className={`rounded-full px-3 py-2 text-xs ${tag(detail).className}`}>{tag(detail).label}</span>{session?.permissions.coaches?.edit && <DropdownMenu><DropdownMenuTrigger className="rounded-lg border px-3 py-1.5 text-lg leading-none" aria-label="Payroll commands">…</DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem disabled={!detail.email || busy} onClick={() => setEmailDialogOpen(true)}>Send details by email</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}</div></div>
        <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}><DialogContent><DialogHeader showCloseButton><DialogTitle>Send payroll details</DialogTitle><DialogDescription>Send the {monthName(period)} session breakdown and total to {detail.email || 'this coach'}. The email is sent in the coach’s language.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setEmailDialogOpen(false)} disabled={busy}>Cancel</Button><Button disabled={!detail.email || busy} onClick={() => void run(async () => { await emailCoachPayroll(customerId, period, coachId); setEmailDialogOpen(false) })}>{busy ? 'Sending…' : 'Send email'}</Button></DialogFooter></DialogContent></Dialog>
        <Dialog open={acceptInvoiceDialogOpen} onOpenChange={setAcceptInvoiceDialogOpen}><DialogContent><DialogHeader showCloseButton><DialogTitle>Accept invoice as sent?</DialogTitle><DialogDescription>Approve the coach’s invoice for {euro(detail.invoiceAmount ?? 0, detail.currency)} instead of the calculated {euro(detail.calculatedAmount, detail.currency)}. This decision is recorded in payroll history.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setAcceptInvoiceDialogOpen(false)} disabled={busy}>Cancel</Button><Button disabled={busy || detail.invoiceAmount == null} onClick={() => void run(async () => { await approveCoachPayroll(customerId, period, coachId, note, 'INVOICE'); setAcceptInvoiceDialogOpen(false) })}>{busy ? 'Approving…' : 'Accept invoice'}</Button></DialogFooter></DialogContent></Dialog>
        <Dialog open={payWithoutInvoiceDialogOpen} onOpenChange={setPayWithoutInvoiceDialogOpen}><DialogContent><DialogHeader showCloseButton><DialogTitle>Mark paid without invoice?</DialogTitle><DialogDescription>Record {euro(detail.calculatedAmount, detail.currency)} as paid to {detail.coachName} for {monthName(period)}. This records the payment in payroll history; it does not send money.</DialogDescription></DialogHeader><label className="block text-sm font-medium">Payment date<input type="date" required value={paidAt} onChange={(event) => setPaidAt(event.target.value)} className="mt-2 w-full rounded-lg border bg-background p-2 text-foreground" /></label><DialogFooter><Button variant="outline" onClick={() => setPayWithoutInvoiceDialogOpen(false)} disabled={busy}>Cancel</Button><Button disabled={busy || !paidAt || detail.unpricedSessionCount > 0} onClick={() => void run(async () => { await payCoachPayrollWithoutInvoice(customerId, period, coachId, paidAt); setPayWithoutInvoiceDialogOpen(false) })}>{busy ? 'Recording…' : 'Mark paid'}</Button></DialogFooter></DialogContent></Dialog>
        <div className="grid gap-4 sm:grid-cols-3"><SummaryCard label="Calculated by Ayana" amount={euro(detail.approvedAmount ?? detail.calculatedAmount, detail.currency)} /><SummaryCard label="Invoice received" amount={detail.invoiceAmount == null ? '—' : euro(detail.invoiceAmount, detail.currency)} /><SummaryCard label="Difference" amount={detail.difference == null ? '—' : `${detail.difference > 0 ? '+' : ''}${euro(detail.difference, detail.currency)}`} accent={Boolean(detail.difference)} /></div>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="overflow-hidden rounded-2xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="font-semibold">Session breakdown</h2><span className="text-sm text-muted-foreground">{breakdownRows.length} sessions</span></div><label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" role="switch" checked={onlyInvoiced} onChange={(event) => { setOnlyInvoiced(event.target.checked); setShowAll(false) }} className="size-4 accent-primary" />Invoiced only</label></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[660px] text-left text-sm"><thead className="border-b text-muted-foreground"><tr><th className="p-3">Date</th><th className="p-3">Class</th><th className="p-3 text-right">Attended</th><th className="p-3">Pay basis</th><th className="p-3 text-right">Amount</th><th className="p-3">Invoice line</th></tr></thead><tbody>{visibleBreakdownRows.slice(0, showAll ? undefined : 9).map((line) => {
              const matched = detail.reconciliation.matches.find((item) => item.sessionId === line.sessionId)
              return <tr key={line.sessionId} className="border-b last:border-0"><td className="whitespace-nowrap p-3">{new Date(line.startsAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: line.timezone })}</td><td className="p-3"><Link className="hover:underline" to={`/class-sessions/${encodeURIComponent(line.sessionId)}`}>{line.className}</Link><div className="text-xs text-muted-foreground">{line.locationName}</div></td><td className="p-3 text-right">{line.attendedCount ?? '—'}</td><td className="p-3">{line.payBasis}</td><td className="p-3 text-right font-medium">{line.amount == null ? '—' : euro(line.amount, line.currency)}</td><td className="p-3">{line.status === 'CANCELLED' ? <span className="text-red-700">Cancelled</span> : matched ? '✓ Matched' : line.unpriced ? 'Amount not calculated' : detail.hasInvoice ? '—' : 'Awaiting invoice'}</td></tr>
            })}</tbody></table></div>
            {visibleBreakdownRows.length > 9 && <button onClick={() => setShowAll(!showAll)} className="w-full border-t p-3 text-sm text-primary hover:bg-muted">{showAll ? 'Show less' : `Show all ${visibleBreakdownRows.length} sessions`}</button>}
            {detail.adjustments.length > 0 && <div className="border-t p-4 text-sm"><strong>Prior month adjustments</strong>{detail.adjustments.map((item) => <div key={item.sourcePeriod} className="mt-1 flex justify-between"><span>{item.sourcePeriod} · {item.reason}</span><b>{euro(item.amount, detail.currency)}</b></div>)}</div>}
            {detail.status !== 'OPEN' && detail.postApprovalDelta !== 0 && <div className="border-t bg-amber-50 p-4 text-sm text-amber-900">Session values changed after approval by {euro(detail.postApprovalDelta, detail.currency)}. The approved amount remains frozen.</div>}
          </section>
          <div className="space-y-4">
            <section className="rounded-2xl bg-[#291711] p-4 text-white"><details className="group"><summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-white marker:hidden">Invoice reconciliation<span aria-hidden="true" className="text-white/70 transition-transform group-open:rotate-180">⌄</span></summary><p className="mt-2 text-sm text-white/70">{detail.invoiceAnalysis ? `${detail.reconciliation.matched} of ${detail.reconciliation.invoiceLineCount} invoice lines linked to sessions. This does not confirm attendance or amounts.` : detail.hasInvoice ? 'Run AI reconciliation to compare the invoice with the database sessions.' : 'Upload the coach invoice to compare it with the database sessions.'}</p>
              {detail.invoiceAnalysis && (detail.invoiceAnalysis.summary || detail.invoiceAnalysis.findings.length > 0) && <div className="mt-3 rounded-lg bg-white/10 p-3 text-sm"><h3 className="font-medium text-white">AI analysis</h3>{detail.invoiceAnalysis.summary && <p className="mt-3">{detail.invoiceAnalysis.summary}</p>}{detail.invoiceAnalysis.findings.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-white/85">{detail.invoiceAnalysis.findings.map((finding, index) => <li key={index}>{finding}</li>)}</ul>}</div>}
              {detail.hasInvoice && detail.difference !== null && <p className="mt-3 text-sm text-white/70">Invoice difference: {euro(detail.difference, detail.currency)} · {detail.reconciliation.unmatched.length} invoice line(s) unmatched · {detail.reconciliation.unmatchedSessions.length} session(s) unmatched · {detail.reconciliation.reviewMatches} uncertain match(es).</p>}
              {detail.invoiceAnalysis && detail.reconciliation.unmatched.length > 0 && <div className="mt-3 rounded-lg border border-amber-300/40 bg-amber-100/10 p-3 text-sm"><h3 className="font-semibold text-amber-100">Invoice lines without a matching session ({detail.reconciliation.unmatched.length})</h3><div className="mt-2 max-h-64 overflow-auto">{detail.reconciliation.unmatched.map((index) => { const line = detail.invoiceLines[index]; return line ? <div key={index} className="grid grid-cols-[1fr_auto_auto] gap-3 border-t border-white/20 py-2 first:border-0"><span>{line.date || 'No date'}</span><span>{line.time || 'No time'}</span><strong className="text-right">{euro(line.amount, detail.invoiceCurrency || detail.currency)}</strong></div> : null })}</div></div>}
              </details>{detail.extractionError && <p className="mt-3 text-sm text-rose-200">{detail.extractionError}</p>}
              {detail.status === 'OPEN' && <div className="mt-4 space-y-2">
                <label className="block cursor-pointer rounded-lg bg-primary px-3 py-2 text-center text-sm font-medium text-primary-foreground hover:opacity-90">{busy ? 'Working…' : detail.hasInvoice ? 'Replace invoice' : 'Upload invoice'}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.xls,application/pdf,image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void run(() => uploadCoachInvoice(customerId, period, coachId, file)); event.target.value = '' }} /></label>
                {!detail.hasInvoice && session?.permissions.coaches?.edit && <button disabled={busy || detail.unpricedSessionCount > 0} onClick={() => setPayWithoutInvoiceDialogOpen(true)} className="w-full rounded-lg border border-white/30 px-3 py-2 text-sm disabled:opacity-50">Paid without invoice · {euro(detail.calculatedAmount, detail.currency)}</button>}
                {detail.hasInvoice && <button disabled={busy} onClick={() => void run(() => reconcileCoachInvoice(customerId, period, coachId))} className="w-full rounded-lg border border-white/30 px-3 py-2 text-sm">Run reconciliation again</button>}
                {detail.extractionStatus === 'READY' && <><textarea aria-label="Approval note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Approval note (optional)" className="min-h-20 w-full rounded-lg bg-white p-2 text-sm text-foreground" /><button disabled={busy || !detail.invoiceAnalysis || detail.unpricedSessionCount > 0} onClick={() => void run(() => approveCoachPayroll(customerId, period, coachId, note))} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Approve {euro(detail.calculatedAmount, detail.currency)}</button></>}
                {detail.email && detail.hasInvoice && <button disabled={busy || detail.extractionStatus !== 'READY' || !detail.invoiceAnalysis || detail.invoiceAmount == null} className="w-full rounded-lg border border-white/30 px-3 py-2 text-center text-sm disabled:opacity-50" onClick={() => void run(() => emailCoachPayrollCorrection(customerId, period, coachId))}>Ask coach to correct by email</button>}
                {detail.extractionStatus === 'READY' && detail.invoiceAnalysis && detail.invoiceAmount != null && <button disabled={busy} className="w-full px-3 py-2 text-sm text-white/80 hover:text-white disabled:opacity-50" onClick={() => setAcceptInvoiceDialogOpen(true)}>Accept invoice as sent ({euro(detail.invoiceAmount, detail.currency)})</button>}
              </div>}
              {detail.status === 'APPROVED' && <div className="mt-4 space-y-2"><label className="block text-xs">Payment reference (optional)<input value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 w-full rounded-lg bg-white p-2 text-sm text-foreground" /></label><label className="block text-xs">Paid on<input type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} className="mt-1 w-full rounded-lg bg-white p-2 text-sm text-foreground" /></label><button disabled={busy} onClick={() => void run(() => payCoachPayroll(customerId, period, coachId, reference, paidAt))} className="w-full rounded-lg bg-primary p-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Record payment</button><button disabled={busy} onClick={() => void run(() => reopenCoachPayroll(customerId, period, coachId))} className="w-full rounded-lg border border-white/30 p-2 text-sm">Reopen approval</button></div>}
              {detail.status === 'PAID' && <p className="mt-4 text-sm">Paid {detail.paidAt ? new Date(detail.paidAt).toLocaleDateString('en-GB') : ''} · {detail.paymentReference}</p>}
            </section>
            {detail.hasInvoice && <section className="rounded-2xl border bg-card p-4"><div className="flex justify-between gap-2"><h2 className="font-semibold">Invoice</h2><div className="flex items-center gap-2">{/\.(pdf|png|jpe?g|webp|xlsx)$/i.test(detail.invoiceFileName || '') && <button disabled={busy} onClick={() => void viewInvoice()} className="rounded-md p-1 text-primary hover:bg-muted" aria-label="View invoice" title="View invoice"><HugeiconsIcon icon={EyeIcon} className="size-4" /></button>}<button disabled={busy} onClick={() => void downloadInvoice()} className="rounded-md p-1 text-primary hover:bg-muted" aria-label="Download invoice" title="Download invoice"><HugeiconsIcon icon={Download01Icon} className="size-4" /></button></div></div><p className="mt-2 break-all text-sm">{detail.invoiceFileName}</p><p className="text-xs text-muted-foreground">{detail.invoiceNumber ? `#${detail.invoiceNumber}` : 'Invoice number not found'}</p><p className="mt-3 text-right font-semibold">{detail.invoiceAmount == null ? '—' : euro(detail.invoiceAmount, detail.invoiceCurrency || detail.currency)}</p>{detail.invoiceLines.length > 0 && <div className="mt-3 max-h-72 overflow-auto border-t pt-2 text-xs">{detail.invoiceLines.map((line, index) => { const matched = !detail.reconciliation.unmatched.includes(index); return <div key={index} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 border-b py-2 last:border-0"><span>{line.date || '—'}</span><span>{line.time || '—'}</span><b className="text-right">{euro(line.amount, detail.currency)}</b><span role="img" aria-label={detail.invoiceAnalysis ? matched ? 'Matched' : 'Not matched' : 'Not analyzed'} title={detail.invoiceAnalysis ? matched ? 'Matched' : 'Not matched' : 'Not analyzed'} className={`flex justify-center ${detail.invoiceAnalysis ? matched ? 'text-emerald-600' : 'text-red-600' : 'text-muted-foreground'}`}>{detail.invoiceAnalysis ? <HugeiconsIcon icon={matched ? Tick02Icon : Cancel01Icon} className="size-4" strokeWidth={2.5} /> : '—'}</span></div> })}</div>}</section>}
            {detail.actions.length > 0 && <section className="rounded-2xl border bg-card p-4"><h2 className="font-semibold">History</h2><div className="mt-3 space-y-2 text-sm">{detail.actions.map((action) => <div key={action.id} className="border-t pt-2"><div className="flex justify-between gap-2"><strong>{action.kind === 'APPROVED' ? 'Approved' : action.kind === 'PAID' ? 'Payment recorded' : 'Reopened'}</strong><span className="text-muted-foreground">{new Date(action.createdAt).toLocaleString('en-GB')}</span></div>{action.note && <p className="mt-1 text-muted-foreground">{action.note}</p>}</div>)}</div></section>}
          </div>
        </div>
      </>}
    </PageSurface></div>
  </>
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) { return <div><p className="text-xs text-white/70">{label}</p><p className="mt-1 text-3xl font-bold">{value}</p><p className="text-xs text-white/60">{detail}</p></div> }
function SummaryCard({ label, amount, accent = false }: { label: string; amount: string; accent?: boolean }) { return <div className={`rounded-2xl border p-4 ${accent ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'}`}><p className="text-sm opacity-70">{label}</p><p className="mt-2 text-3xl font-bold">{amount}</p></div> }
