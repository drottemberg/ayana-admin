import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  allocatePartnerSettlementRequest,
  createPartnerSettlementRequest,
  deletePartnerSettlementRequest,
  getPartnerRevenuesRequest,
  getPartnerSettlementsRequest,
  updatePartnerSettlementRequest,
  type PartnerRevenueRow,
  type PartnerSettlementRow,
} from './api'

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const money = (value: number, code: string) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: code }).format(value)
const cents = (value: number) => Math.round(value * 100)
const existingSelection = (settlement?: PartnerSettlementRow) => Object.fromEntries(
  (settlement?.allocations ?? []).map((allocation) => [allocation.partnerRevenueId, allocation.amount.toFixed(2)]),
)

export function PartnerSettlementManager({ customerId, integrationId, integrationName }: { customerId: string; integrationId: string; integrationName?: string }) {
  const [revenues, setRevenues] = useState<PartnerRevenueRow[]>([])
  const [settlements, setSettlements] = useState<PartnerSettlementRow[]>([])
  const [receivedAt, setReceivedAt] = useState(today())
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('EUR')
  const [reference, setReference] = useState('')
  const [selectedSettlementId, setSelectedSettlementId] = useState('')
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState(false)
  const [editReceivedAt, setEditReceivedAt] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editCurrency, setEditCurrency] = useState('EUR')
  const [editReference, setEditReference] = useState('')
  const [editNote, setEditNote] = useState('')

  const reload = useCallback(async (preferredId?: string) => {
    const [nextRevenues, nextSettlements] = await Promise.all([
      getPartnerRevenuesRequest(customerId, integrationId),
      getPartnerSettlementsRequest(customerId, integrationId),
    ])
    setRevenues(nextRevenues)
    setSettlements(nextSettlements)
    const nextId = preferredId ?? selectedSettlementId
    const nextSettlement = nextSettlements.find((item) => item.id === nextId)
      ?? nextSettlements.find((item) => item.allocatedAmount < item.amount)
      ?? nextSettlements[0]
    setSelectedSettlementId(nextSettlement?.id ?? '')
    setSelected(existingSelection(nextSettlement))
  }, [customerId, integrationId, selectedSettlementId])

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([getPartnerRevenuesRequest(customerId, integrationId), getPartnerSettlementsRequest(customerId, integrationId)])
      .then(([nextRevenues, nextSettlements]) => {
        if (!active) return
        setRevenues(nextRevenues)
        setSettlements(nextSettlements)
        const nextSettlement = nextSettlements.find((item) => item.allocatedAmount < item.amount) ?? nextSettlements[0]
        setSelectedSettlementId(nextSettlement?.id ?? '')
        setSelected(existingSelection(nextSettlement))
      })
      .catch((error) => { if (active) toast.error(error instanceof Error ? error.message : 'Could not load partner settlements.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [customerId, integrationId])

  const currentSettlement = settlements.find((item) => item.id === selectedSettlementId)
  const existingByRevenue = useMemo(() => new Map((currentSettlement?.allocations ?? []).map((item) => [item.partnerRevenueId, item.amount])), [currentSettlement])
  const allocatable = useMemo(() => revenues.filter((item) => item.currency === currentSettlement?.currency
    && (cents(item.amountTtc - item.paidAmount + (existingByRevenue.get(item.id) ?? 0)) > 0 || existingByRevenue.has(item.id))), [revenues, currentSettlement?.currency, existingByRevenue])
  const selectedCents = Object.values(selected).reduce((sum, value) => sum + (Number.isFinite(Number(value)) ? cents(Number(value)) : 0), 0)
  const remainingCents = currentSettlement ? cents(currentSettlement.amount) - selectedCents : 0
  const selectedTotal = selectedCents / 100
  const invalidAmounts = Object.entries(selected).some(([revenueId, value]) => {
    const revenue = revenues.find((item) => item.id === revenueId)
    const amountValue = Number(value)
    const maximum = revenue ? cents(revenue.amountTtc - revenue.paidAmount + (existingByRevenue.get(revenueId) ?? 0)) : 0
    return !value || !Number.isFinite(amountValue) || cents(amountValue) <= 0
      || Math.abs(amountValue * 100 - cents(amountValue)) > 0.000001 || cents(amountValue) > maximum
  })
  const original = existingSelection(currentSettlement)
  const selectionChanged = Object.keys({ ...selected, ...original }).some((id) => selected[id] !== original[id])

  const createSettlement = async () => {
    if (!(Number(amount) > 0) || !receivedAt || !/^[A-Z]{3}$/.test(currency.trim().toUpperCase())) {
      toast.error('Enter a date, amount and three-letter currency for the transfer.')
      return
    }
    setLoading(true)
    try {
      const settlement = await createPartnerSettlementRequest(customerId, integrationId, {
        receivedAt,
        amount: Number(amount),
        currency: currency.trim().toUpperCase(),
        ...(reference.trim() ? { externalReference: reference.trim() } : {}),
      })
      setAmount('')
      setReference('')
      setSelectedSettlementId(settlement.id)
      await reload(settlement.id)
      toast.success('Partner transfer recorded. Allocate it to the corresponding sessions.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not record the partner transfer.') }
    finally { setLoading(false) }
  }

  const allocate = async () => {
    if (!currentSettlement || !selectionChanged) return
    if (remainingCents < 0 || invalidAmounts) {
      toast.error('The allocations must fit the transfer balance and each revenue amount.')
      return
    }
    setLoading(true)
    try {
      const rows = Object.entries(selected).map(([partnerRevenueId, value]) => ({ partnerRevenueId, amount: Number(value) }))
      const nextSettlements = await allocatePartnerSettlementRequest(customerId, integrationId, currentSettlement.id, rows)
      setSettlements(nextSettlements)
      setRevenues(await getPartnerRevenuesRequest(customerId, integrationId))
      setSelected(existingSelection(nextSettlements.find((item) => item.id === currentSettlement.id)))
      toast.success('Transfer allocations saved.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not allocate the transfer.') }
    finally { setLoading(false) }
  }

  const beginEdit = () => {
    if (!currentSettlement) return
    setEditReceivedAt(currentSettlement.receivedAt.slice(0, 10))
    setEditAmount(currentSettlement.amount.toFixed(2))
    setEditCurrency(currentSettlement.currency)
    setEditReference(currentSettlement.externalReference ?? '')
    setEditNote(currentSettlement.note ?? '')
    setEditingTransfer(true)
  }

  const saveTransfer = async () => {
    if (!currentSettlement || !editReceivedAt || cents(Number(editAmount)) <= 0) {
      toast.error('Enter a valid transfer date and amount.')
      return
    }
    setLoading(true)
    try {
      await updatePartnerSettlementRequest(customerId, integrationId, currentSettlement.id, {
        receivedAt: editReceivedAt, amount: Number(editAmount), currency: editCurrency,
        externalReference: editReference, note: editNote,
      })
      await reload(currentSettlement.id)
      setEditingTransfer(false)
      toast.success('Transfer updated.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update the transfer.') }
    finally { setLoading(false) }
  }

  const deleteTransfer = async () => {
    if (!currentSettlement || !window.confirm('Delete this transfer and all its allocations?')) return
    setLoading(true)
    try {
      await deletePartnerSettlementRequest(customerId, integrationId, currentSettlement.id)
      setSelectedSettlementId('')
      setEditingTransfer(false)
      await reload('')
      toast.success('Transfer and its allocations deleted.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete the transfer.') }
    finally { setLoading(false) }
  }

  return <section className="space-y-3 rounded-lg border border-border p-4">
    <div><h3 className="text-sm font-semibold">Partner transfers{integrationName ? ` · ${integrationName}` : ''}</h3><p className="text-xs text-muted-foreground">Record a bank transfer, then allocate it to the sessions it pays. Partial allocations are supported.</p></div>
    <div className="grid gap-2 md:grid-cols-[1fr_1fr_100px_1.2fr_auto] md:items-end">
      <label className="grid gap-1 text-xs font-medium">Received on<input type="date" className="h-9 rounded-md border bg-background px-3 text-sm" value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-medium">Amount<input type="number" min="0.01" step="0.01" className="h-9 rounded-md border bg-background px-3 text-sm" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-medium">Currency<input maxLength={3} className="h-9 rounded-md border bg-background px-3 text-sm uppercase" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></label>
      <label className="grid gap-1 text-xs font-medium">Partner reference (optional)<input className="h-9 rounded-md border bg-background px-3 text-sm" value={reference} onChange={(event) => setReference(event.target.value)} /></label>
      <Button type="button" disabled={loading} onClick={() => void createSettlement()}>Record transfer</Button>
    </div>
    {settlements.length ? <div className="grid gap-2 md:grid-cols-[1fr_2fr] md:items-end">
      <label className="grid gap-1 text-xs font-medium">Transfer to allocate<select className="h-9 rounded-md border bg-background px-3 text-sm" value={selectedSettlementId} onChange={(event) => {
        const nextId = event.target.value
        setSelectedSettlementId(nextId)
        setSelected(existingSelection(settlements.find((item) => item.id === nextId)))
        setEditingTransfer(false)
      }}>
        <option value="">Choose a transfer</option>
        {settlements.map((item) => <option key={item.id} value={item.id}>{new Date(item.receivedAt).toLocaleDateString('fr-FR')} · {money(item.allocatedAmount, item.currency)} / {money(item.amount, item.currency)}{item.externalReference ? ` · ${item.externalReference}` : ''}</option>)}
      </select></label>
      {currentSettlement ? <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="mr-auto text-muted-foreground">Select revenues below to allocate this transfer.</span>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={beginEdit}>Edit transfer</Button>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void deleteTransfer()}>Delete transfer</Button>
      </div> : null}
    </div> : null}
    {editingTransfer && currentSettlement ? <div className="grid gap-2 rounded-md border p-3 md:grid-cols-[1fr_1fr_100px_1.2fr]">
      <label className="grid gap-1 text-xs font-medium">Received on<input type="date" className="h-9 rounded-md border bg-background px-3 text-sm" value={editReceivedAt} onChange={(event) => setEditReceivedAt(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-medium">Amount<input type="number" min="0.01" step="0.01" className="h-9 rounded-md border bg-background px-3 text-sm" value={editAmount} onChange={(event) => setEditAmount(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-medium">Currency<input maxLength={3} className="h-9 rounded-md border bg-background px-3 text-sm uppercase" value={editCurrency} onChange={(event) => setEditCurrency(event.target.value.toUpperCase())} /></label>
      <label className="grid gap-1 text-xs font-medium">Partner reference<input className="h-9 rounded-md border bg-background px-3 text-sm" value={editReference} onChange={(event) => setEditReference(event.target.value)} /></label>
      <label className="grid gap-1 text-xs font-medium md:col-span-3">Note<input className="h-9 rounded-md border bg-background px-3 text-sm" value={editNote} onChange={(event) => setEditNote(event.target.value)} /></label>
      <div className="flex items-end gap-2"><Button type="button" size="sm" disabled={loading} onClick={() => void saveTransfer()}>Save transfer</Button><Button type="button" size="sm" variant="outline" onClick={() => setEditingTransfer(false)}>Cancel</Button></div>
    </div> : null}
    {loading ? <p className="text-xs text-muted-foreground">Loading partner revenue…</p> : null}
    {currentSettlement ? <>
      <div role="status" aria-live="polite" className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm ${remainingCents < 0 ? 'border-destructive text-destructive' : 'bg-muted/40'}`}>
        <span>Transfer: <strong>{money(currentSettlement.amount, currentSettlement.currency)}</strong></span>
        <span aria-hidden="true">−</span>
        <span>Selected allocations: <strong>{money(selectedTotal, currentSettlement.currency)}</strong></span>
        <span aria-hidden="true">=</span>
        <span className="font-semibold">Remaining to allocate: {money(remainingCents / 100, currentSettlement.currency)}</span>
      </div>
      <div className="max-h-64 overflow-auto rounded-md border">
        <div className="grid grid-cols-[32px_1fr_110px_110px_140px] gap-2 border-b bg-muted/40 px-3 py-2 text-xs font-semibold"><span></span><span>Session</span><span>Status</span><span>Outstanding</span><span>Allocate</span></div>
        {allocatable.map((item) => {
          const paidElsewhere = item.paidAmount - (existingByRevenue.get(item.id) ?? 0)
          const maximumCents = Math.max(0, cents(item.amountTtc - paidElsewhere))
          const outstanding = maximumCents / 100
          const checked = selected[item.id] !== undefined
          const previewPaidCents = cents(paidElsewhere) + (checked ? cents(Number(selected[item.id]) || 0) : 0)
          const previewStatus = previewPaidCents >= cents(item.amountTtc) ? 'Paid' : previewPaidCents > 0 ? 'Partial' : 'Pending'
          return <div key={item.id} className="grid grid-cols-[32px_1fr_110px_110px_140px] items-center gap-2 border-b px-3 py-2 text-xs last:border-0">
            <input type="checkbox" aria-label={`Allocate ${item.id}`} checked={checked} disabled={loading || (!checked && remainingCents <= 0)} onChange={(event) => setSelected((current) => {
              const next = { ...current }
              if (event.target.checked) {
                const currentCents = Object.values(current).reduce((sum, value) => sum + cents(Number(value) || 0), 0)
                const availableCents = Math.min(maximumCents, cents(currentSettlement.amount) - currentCents)
                if (availableCents > 0) next[item.id] = (availableCents / 100).toFixed(2)
              }
              else delete next[item.id]
              return next
            })} />
            <span>{new Date(item.sessionStartTime).toLocaleString('fr-FR')} · {item.amountSource === 'EGYM_CONFIGURED_RATE' ? 'Wellpass' : 'ClassPass'}</span>
            <span>{previewStatus}</span>
            <span>{money(outstanding, item.currency)}</span>
            <input aria-label={`Allocation for ${item.id}`} disabled={!checked || loading} type="number" min="0.01" max={Math.min(outstanding, Math.max(0, (remainingCents + cents(Number(selected[item.id]) || 0)) / 100))} step="0.01" className="h-8 rounded-md border bg-background px-2 text-right" value={selected[item.id] ?? ''} onChange={(event) => setSelected((current) => ({ ...current, [item.id]: event.target.value }))} />
          </div>
        })}
        {!allocatable.length ? <p className="p-3 text-xs text-muted-foreground">No unpaid partner revenue in {currentSettlement.currency}.</p> : null}
      </div>
      <div className="flex items-center justify-between gap-3"><span className={invalidAmounts ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{invalidAmounts ? 'Enter a valid amount within the outstanding balance.' : selectionChanged ? 'Unsaved allocations' : 'Allocations saved'}</span><Button type="button" size="sm" disabled={loading || !selectionChanged || remainingCents < 0 || invalidAmounts} onClick={() => void allocate()}>Save allocations</Button></div>
    </> : null}
    {!loading && !revenues.length ? <p className="text-xs text-muted-foreground">No partner revenue has been generated for completed sessions yet.</p> : null}
  </section>
}
