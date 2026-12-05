import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { AppDrawer } from '@/components/app/AppDrawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SelectInputAsync } from '@/components/ui/select-input'
import { createPageHeaderAction, PageHeader } from '@/components/ui/page-header'
import { useConnect } from '@/features/app/use-connect'
import { getAppMode } from '@/features/app/app-mode'
import { getCustomersListRequest } from '@/features/customers/api'
import {
  createPricingOptionCategoryRequest,
  getPricingOptionCategoriesRequest,
  reorderPricingOptionCategoriesRequest,
  updatePricingOptionCategoryRequest,
  type PricingOptionCategory,
} from '@/features/pricing-options/api'
import type { Customer } from '@/types/customer'

export default function PricingOptionCategoriesPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { session } = useConnect()
  const isAdmin = getAppMode() === 'admin'
  const activeOrganization = session?.currentOrganization
  const activeCustomerId = activeOrganization?.isCustomer
    ? activeOrganization.id ?? ''
    : activeOrganization?.parentId ?? activeOrganization?.parent?.id ?? ''
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const customerId = isAdmin ? selectedCustomer?.id ?? searchParams.get('f.customerId') ?? '' : activeCustomerId
  const [editing, setEditing] = useState<PricingOptionCategory | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [name, setName] = useState('')
  const [position, setPosition] = useState('1')
  const [isActive, setIsActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const canEdit = Boolean(session?.permissions.pricingOptions?.edit)
  const queryKey = ['pricing-options', 'categories', customerId] as const
  const categoriesQuery = useQuery({
    queryKey,
    queryFn: () => getPricingOptionCategoriesRequest(customerId),
    enabled: Boolean(customerId),
  })
  const categories = categoriesQuery.data ?? []

  useEffect(() => {
    if (!drawerOpen) return
    setName(editing?.name ?? '')
    setPosition(String((editing?.sortOrder ?? categories.length) + 1))
    setIsActive(editing?.isActive ?? true)
  }, [drawerOpen, editing, categories.length])

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pricing-options'] }),
      queryClient.invalidateQueries({ queryKey: ['pricing-option-categories', customerId] }),
    ])
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customerId || !name.trim() || saving) return
    const parsedPosition = Number(position)
    if (editing && (!Number.isInteger(parsedPosition) || parsedPosition < 1 || parsedPosition > categories.length)) {
      toast.error(`Position must be between 1 and ${categories.length}.`)
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await updatePricingOptionCategoryRequest(customerId, editing, { name: name.trim(), isActive, position: parsedPosition })
      } else {
        await createPricingOptionCategoryRequest(customerId, name.trim())
      }
      await refresh()
      setDrawerOpen(false)
      setEditing(null)
      toast.success(editing ? 'Category updated.' : 'Category created.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the category.')
    } finally {
      setSaving(false)
    }
  }

  const move = async (index: number, direction: -1 | 1) => {
    const next = index + direction
    if (!customerId || next < 0 || next >= categories.length || saving) return
    const ids = categories.map((category) => category.id)
    ;[ids[index], ids[next]] = [ids[next], ids[index]]
    setSaving(true)
    try {
      await reorderPricingOptionCategoriesRequest(customerId, ids)
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reorder categories.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <PageHeader
      title="Pricing option categories"
      subtitle="Organize pricing options independently from product categories."
      tabs={[
        { key: 'pricing-options', label: 'Pricing options', onClick: () => navigate('/pricing-options') },
        { key: 'categories', label: 'Categories', active: true },
      ]}
      primaryAction={canEdit && customerId ? createPageHeaderAction('Add category', () => { setEditing(null); setDrawerOpen(true) }) : undefined}
    />
    <section className="grid gap-4 p-4 md:p-6">
      {isAdmin ? <div className="max-w-md"><SelectInputAsync<Customer>
        label="Customer"
        placeholder="Select customer"
        queryKey={['pricing-option-categories', 'customers']}
        queryFn={(search) => getCustomersListRequest({ contractId: null }, search)}
        getOption={(item) => ({ value: item.id, label: item.name })}
        selectedItems={selectedCustomer ? [selectedCustomer] : []}
        value={customerId}
        onValueChange={() => setSelectedCustomer(null)}
        onSelectedItemsChange={(items) => setSelectedCustomer(items[0] ?? null)}
      /></div> : null}
      {!customerId ? <p className="text-muted-foreground">Select a customer to manage its pricing option categories.</p>
        : categoriesQuery.isLoading ? <p className="text-muted-foreground">Loading categories...</p>
        : categoriesQuery.isError ? <p className="text-destructive">Could not load categories.</p>
        : categories.length ? <div className="grid gap-2">
          {categories.map((category, index) => <div key={category.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
            <span className="w-7 text-sm text-muted-foreground">{index + 1}</span>
            <span className="min-w-0 flex-1 font-semibold">{category.name}</span>
            <span className="text-sm text-muted-foreground">{category.isActive ? 'Active' : 'Disabled'}</span>
            {canEdit ? <>
              <Button variant="outline" size="sm" disabled={saving || index === 0} onClick={() => void move(index, -1)}>↑</Button>
              <Button variant="outline" size="sm" disabled={saving || index === categories.length - 1} onClick={() => void move(index, 1)}>↓</Button>
              <Button variant="outline" size="sm" onClick={() => { setEditing(category); setDrawerOpen(true) }}>Edit</Button>
            </> : null}
          </div>)}
        </div> : <p className="text-muted-foreground">No pricing option categories yet.</p>}
    </section>
    <AppDrawer
      open={drawerOpen}
      onOpenChange={(open) => { setDrawerOpen(open); if (!open) setEditing(null) }}
      title={editing ? 'Edit category' : 'Add category'}
      description="Category for this customer’s pricing options."
      contentClassName="sm:max-w-lg"
    >
      <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
        <div className="grid flex-1 content-start gap-4 overflow-y-auto px-5 py-3">
          <label className="grid gap-1.5 text-sm font-medium">Name<Input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
          {editing ? <>
            <label className="grid gap-1.5 text-sm font-medium">Position<Input type="number" min="1" max={categories.length} required value={position} onChange={(event) => setPosition(event.target.value)} /></label>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />Active</label>
          </> : null}
        </div>
        <div className="flex justify-end gap-2 border-t p-5">
          <Button type="button" variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
          <Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save category'}</Button>
        </div>
      </form>
    </AppDrawer>
  </>
}
