import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AppDrawer } from '@/components/app/AppDrawer'
import { DetailCard } from '@/components/app/DetailCard'
import { Button } from '@/components/ui/button'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { Input } from '@/components/ui/input'
import { MultiselectInput, SelectInput } from '@/components/ui/select-input'
import { createCoachCompensationRequest, getCoachCompensationRequest, getCustomerClassTypesRequest, updateCoachCompensationRequest, type CoachCompensationRule, type CoachCompensationTier } from './api'
import { getAllLocationsForCustomerRequest } from '@/features/locations/api'
import { getAppMode } from '@/features/app/app-mode'

const today = () => new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
type TierDraft = { minAttendees: string; amount: string }
const initialTiers = (): TierDraft[] => [{ minAttendees: '0', amount: '0' }, { minAttendees: '1', amount: '' }]

export function CoachCompensationModule({ customerId, coachId, canEdit }: { customerId: string; coachId: string; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const key = ['coach-compensation', customerId, coachId]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => getCoachCompensationRequest(customerId, coachId) })
  const { data: locations = [] } = useQuery({ queryKey: ['coach-compensation-locations', customerId], queryFn: () => getAllLocationsForCustomerRequest(customerId) })
  const { data: classes = [] } = useQuery({ queryKey: ['coach-compensation-classes', customerId], queryFn: () => getCustomerClassTypesRequest(customerId) })
  const [editing, setEditing] = useState<CoachCompensationRule | null>(null)
  const [open, setOpen] = useState(false)
  const [locationScope, setLocationScope] = useState<'ALL' | 'SPECIFIC'>('ALL')
  const [classScope, setClassScope] = useState<'ALL' | 'SPECIFIC'>('ALL')
  const [locationIds, setLocationIds] = useState<string[]>([])
  const [classTypeIds, setClassTypeIds] = useState<string[]>([])
  const [mode, setMode] = useState<'FIXED' | 'TIERED'>('FIXED')
  const [fixedAmount, setFixedAmount] = useState('')
  const [tiers, setTiers] = useState<TierDraft[]>(initialTiers)
  const [effectiveFrom, setEffectiveFrom] = useState(today())
  const [versionAction, setVersionAction] = useState<'KEEP' | 'NEW'>('NEW')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setLocationScope(editing?.locationIds.length ? 'SPECIFIC' : 'ALL')
    setClassScope(editing?.classTypeIds.length ? 'SPECIFIC' : 'ALL')
    setLocationIds(editing?.locationIds ?? [])
    setClassTypeIds(editing?.classTypeIds ?? [])
    setMode(editing?.mode ?? 'FIXED')
    setFixedAmount(editing?.fixedAmount == null ? '' : String(editing.fixedAmount))
    setTiers(editing?.tiers?.length ? editing.tiers.map((tier) => ({ minAttendees: String(tier.minAttendees), amount: String(tier.amount) })) : initialTiers())
    setEffectiveFrom(today())
    setVersionAction('NEW')
  }, [open, editing])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!effectiveFrom || (locationScope === 'SPECIFIC' && !locationIds.length) || (classScope === 'SPECIFIC' && !classTypeIds.length)) {
      toast.error('Set an effective date and choose at least one location and class when using a specific scope.')
      return
    }
    const parsedTiers: CoachCompensationTier[] = mode === 'TIERED' ? tiers.map((tier) => ({ minAttendees: Number(tier.minAttendees), amount: Number(tier.amount.replace(',', '.')) })) : []
    if (mode === 'FIXED' && (fixedAmount.trim() === '' || !Number.isFinite(Number(fixedAmount.replace(',', '.'))) || Number(fixedAmount.replace(',', '.')) < 0)) {
      toast.error('Enter a valid amount per session.')
      return
    }
    if (mode === 'TIERED' && (parsedTiers[0]?.minAttendees !== 0 || tiers.some((tier, index) => tier.minAttendees.trim() === '' || tier.amount.trim() === '' || !Number.isInteger(parsedTiers[index].minAttendees) || parsedTiers[index].minAttendees < 0 || !Number.isFinite(parsedTiers[index].amount) || parsedTiers[index].amount < 0 || (index > 0 && parsedTiers[index].minAttendees <= parsedTiers[index - 1].minAttendees)))) {
      toast.error('Enter an amount for each tier and increasing attendee counts, starting at zero.')
      return
    }
    const payload = { locationIds: locationScope === 'ALL' ? [] : locationIds, classTypeIds: classScope === 'ALL' ? [] : classTypeIds, mode, fixedAmount: mode === 'FIXED' ? Number(fixedAmount.replace(',', '.')) : null, tiers: parsedTiers, effectiveFrom }
    setSaving(true)
    try {
      if (editing) await updateCoachCompensationRequest(customerId, coachId, editing.id, { ...payload, versionAction })
      else await createCoachCompensationRequest(customerId, coachId, payload)
      await queryClient.invalidateQueries({ queryKey: key })
      toast.success('Coach compensation saved and completed sessions recalculated.')
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save coach compensation.')
    } finally { setSaving(false) }
  }

  const locationName = (id: string) => locations.find((location) => location.id === id)?.name || id
  const className = (id: string) => classes.find((item) => item.id === id)?.name || id
  const currentDate = new Date()
  const payrollParams = new URLSearchParams({ period: `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}` })
  if (getAppMode() === 'admin') payrollParams.set('customerId', customerId)
  return <>
    <DetailCard id="module-compensation" title="Coach compensation" actions={<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" to={`/coach-payroll/${encodeURIComponent(coachId)}?${payrollParams.toString()}`}>View payroll</Button>{canEdit ? <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}>Add rate</Button> : null}</div>}>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data?.rules.length ? <p className="text-sm text-muted-foreground">No compensation grid configured.</p> : <div className="space-y-2">
        {data.rules.map((rule) => <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <div className="space-y-1">
            <div className="font-medium">Version {rule.revision} · {rule.mode === 'FIXED' ? `${Number(rule.fixedAmount).toFixed(2)} € / session` : 'Attendance tiers'}</div>
            <div className="text-muted-foreground">{rule.locationIds.length ? rule.locationIds.map(locationName).join(', ') : 'All locations'} · {rule.classTypeIds.length ? rule.classTypeIds.map(className).join(', ') : 'All classes'}</div>
            {rule.mode === 'TIERED' ? <div className="text-muted-foreground">{rule.tiers.map((tier) => `${tier.minAttendees}+ attendees: ${Number(tier.amount).toFixed(2)} €`).join(' · ')}</div> : null}
            <div className="text-muted-foreground">From {new Date(rule.effectiveFrom).toLocaleDateString()} {rule.effectiveUntil ? `until ${new Date(rule.effectiveUntil).toLocaleDateString()}` : '· Current'}</div>
          </div>
          {canEdit ? <Button variant="outline" size="sm" onClick={() => { setEditing(rule); setOpen(true) }}>Edit</Button> : null}
        </div>)}
      </div>}
    </DetailCard>
    <AppDrawer open={open} onOpenChange={setOpen} title={editing ? 'Edit coach compensation' : 'Add coach compensation'} contentClassName="sm:max-w-lg">
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={save}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-3">
          {editing ? <label className="grid gap-1.5 text-sm font-medium">Save as<SelectInput items={[{ value: 'NEW', label: 'Create a new version' }, { value: 'KEEP', label: 'Keep this version' }]} value={versionAction} onValueChange={(value) => { const action = value as 'NEW' | 'KEEP'; setVersionAction(action); setEffectiveFrom(action === 'KEEP' ? editing.effectiveFrom : today()) }} /></label> : null}
          <DateTimePicker label="Effective from" value={effectiveFrom} onValueChange={setEffectiveFrom} required />
          {editing && versionAction === 'KEEP' ? <p className="text-sm text-muted-foreground">Updating this version recalculates completed sessions from its previous or new effective date.</p> : null}
          <label className="grid gap-1.5 text-sm font-medium">Locations<SelectInput items={[{ value: 'ALL', label: 'All locations' }, { value: 'SPECIFIC', label: 'Specific locations' }]} value={locationScope} onValueChange={(value) => setLocationScope(value as 'ALL' | 'SPECIFIC')} /></label>
          {locationScope === 'SPECIFIC' ? <MultiselectInput aria-label="Locations" items={locations.map((item) => ({ value: item.id, label: item.name || item.id }))} value={locationIds} onValueChange={setLocationIds} placeholder="Select locations" /> : null}
          <label className="grid gap-1.5 text-sm font-medium">Classes<SelectInput items={[{ value: 'ALL', label: 'All classes' }, { value: 'SPECIFIC', label: 'Specific classes' }]} value={classScope} onValueChange={(value) => setClassScope(value as 'ALL' | 'SPECIFIC')} /></label>
          {classScope === 'SPECIFIC' ? <MultiselectInput aria-label="Classes" items={classes.map((item) => ({ value: item.id, label: `${item.name} · ${item.locationName}` }))} value={classTypeIds} onValueChange={setClassTypeIds} placeholder="Select classes" /> : null}
          <label className="grid gap-1.5 text-sm font-medium">Rate type<SelectInput items={[{ value: 'FIXED', label: 'Fixed amount per session' }, { value: 'TIERED', label: 'Attendance tiers' }]} value={mode} onValueChange={(value) => setMode(value as 'FIXED' | 'TIERED')} /></label>
          {mode === 'FIXED' ? (
            <label className="grid gap-1.5 text-sm font-medium">Amount per completed session (€)
              <Input type="text" inputMode="decimal" required value={fixedAmount} onChange={(event) => setFixedAmount(event.target.value)} />
            </label>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Pay per completed session, based on attended members</p>
                <p className="text-xs text-muted-foreground">The 0-attendee rate applies when nobody attended. Add a tier at 1 attendee to pay a different amount when someone comes.</p>
              </div>
              {tiers.map((tier, index) => <div key={index} className="flex flex-wrap items-end gap-2">
                {index === 0 ? <div className="min-w-32 flex-1 text-sm font-medium">0 attendees</div> : <label className="grid min-w-32 flex-1 gap-1 text-xs font-medium">From attendees
                  <Input aria-label={`Minimum attendees for tier ${index + 1}`} type="text" inputMode="numeric" value={tier.minAttendees} onChange={(event) => setTiers((current) => current.map((entry, i) => i === index ? { ...entry, minAttendees: event.target.value } : entry))} />
                </label>}
                <label className="grid min-w-32 flex-1 gap-1 text-xs font-medium">Total per session (€)
                  <Input aria-label={`Amount for tier ${index + 1} in euros`} type="text" inputMode="decimal" value={tier.amount} onChange={(event) => setTiers((current) => current.map((entry, i) => i === index ? { ...entry, amount: event.target.value } : entry))} />
                </label>
                {index > 0 ? <Button type="button" variant="outline" onClick={() => setTiers((current) => current.filter((_, i) => i !== index))}>Remove</Button> : null}
              </div>)}
              <Button type="button" variant="outline" onClick={() => setTiers((current) => [...current, { minAttendees: String(Number(current[current.length - 1].minAttendees || 0) + 1), amount: '' }])}>Add tier</Button>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t p-5"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Recalculating…' : 'Save and recalculate'}</Button></div>
      </form>
    </AppDrawer>
  </>
}
