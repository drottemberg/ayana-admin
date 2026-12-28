import { storefrontOrigin } from '@/lib/public-portal'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { State } from 'country-state-city'
import countries from 'world-countries'

import { FormError } from '@/components/form-error'
import { CountrySelectInput } from '@/components/ui/country-select-input'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { PhoneInput } from '@/components/ui/phone-input'
import { SelectInput, SelectInputAsync, type SelectInputItem } from '@/components/ui/select-input'
import { TextInput } from '@/components/ui/text-input'
import { customersQueryKeys } from '@/features/customers/query-keys'
import { getCustomerRequest } from '@/features/customers/api'
import {
  createLocationRequest,
  fetchLocationCustomerOptions,
  updateLocationRequest,
  type CreateLocationPayload,
  type UpdateLocationPayload,
} from '@/features/locations/api'
import { locationsQueryKeys } from '@/features/locations/query-keys'
import { getLocationCoachesRequest } from '@/features/classes/api'
import { classSessionsQueryKeys, classTypesQueryKeys } from '@/features/classes/query-keys'
import { validatePhone } from '@/lib/phone'
import type { Customer } from '@/types/customer'
import type { Location } from '@/types/location'
import { TimezoneUtils } from '@/utils'
import { OrganizationBrandingFields } from '@/features/organizations/OrganizationBrandingFields'
import { saveOrganizationBrandingDraft, type BrandingDraft, type BrandingKind } from '@/features/organizations/organization-branding-api'
import {
  getLocationClientAppLinksRequest,
  updateLocationClientAppLinksRequest,
  type ClientAppLinks,
} from '@/features/customers/customer-settings-api'

const optionalPhone = z
  .string()
  .optional()
  .refine((value) => (value ? !validatePhone(value) : true), 'Enter a valid phone number.')

const locationFormSchema = z.object({
  name: z.string().trim().min(1, 'Location name is required.'),
  slug: z.string().optional(),
  customerId: z.string().trim().min(1, 'Customer is required.'),
  phone: optionalPhone,
  email: z
    .string()
    .optional()
    .refine((value) => !value || z.string().email().safeParse(value).success, 'Enter a valid email.'),
  timezone: z.string().trim().min(1, 'Timezone is required.'),
  currency: z.string().trim().min(1, 'Currency is required.'),
  street: z.string().trim().min(1, 'Address is required.'),
  suite: z.string().optional(),
  city: z.string().trim().min(1, 'City is required.'),
  stateId: z.string().optional(),
  zip: z.string().trim().min(1, 'Zip code is required.'),
  countryId: z.string().trim().min(1, 'Country is required.'),
  description: z.string().optional(),
  classReviewUrl: z.string().trim().optional().or(z.literal('')).refine((value) => !value || (z.string().url().safeParse(value).success && value.startsWith('https://')), 'Enter a valid HTTPS review URL.'),
  orderReviewUrl: z.string().trim().optional().or(z.literal('')).refine((value) => !value || (z.string().url().safeParse(value).success && value.startsWith('https://')), 'Enter a valid HTTPS review URL.'),
  websiteUrl: z.string().trim().optional().or(z.literal('')).refine((value) => !value || (z.string().url().safeParse(value).success && value.startsWith('https://')), 'Enter a valid HTTPS URL.'),
  instagramUrl: z.string().trim().optional().or(z.literal('')).refine((value) => !value || (z.string().url().safeParse(value).success && value.startsWith('https://')), 'Enter a valid HTTPS URL.'),
  defaultCoachId: z.string().optional(),
  contactName: z.string().optional(),
  contactPhone: optionalPhone,
  contactEmail: z
    .string()
    .optional()
    .refine((value) => !value || z.string().email().safeParse(value).success, 'Enter a valid email.'),
})

type LocationFormValues = z.infer<typeof locationFormSchema>

type CreateLocationFormProps = {
  customerId?: string
  location?: Location
  onCancel: () => void
  onSaved: () => Promise<void> | void
  onDirtyChange?: (dirty: boolean) => void
}

const timezoneItems: SelectInputItem[] = TimezoneUtils.getTimezones().map((timezone) => ({
  value: timezone.name,
  label: TimezoneUtils.getTimezoneLabel(timezone),
}))

const currencies = new Map<string, { name: string; symbol: string }>()
countries.forEach((country) => {
  Object.entries(country.currencies ?? {}).forEach(([code, currency]) => currencies.set(code, currency))
})

const currencyItems: SelectInputItem[] = [...currencies.entries()]
  .sort(
    ([codeA, currencyA], [codeB, currencyB]) =>
      currencyA.name.localeCompare(currencyB.name) || codeA.localeCompare(codeB),
  )
  .map(([code, currency]) => ({
    value: code,
    label: `${code} — ${currency.name}${currency.symbol ? ` (${currency.symbol})` : ''}`,
  }))

export function CreateLocationForm({
  customerId,
  location,
  onCancel,
  onSaved,
  onDirtyChange,
}: CreateLocationFormProps) {
  const isEditMode = Boolean(location?.id)
  const initialCustomerId = location?.parentId ?? customerId
  const queryClient = useQueryClient()
  const [brandingDraft, setBrandingDraft] = useState<BrandingDraft>({})
  const [appLinks, setAppLinks] = useState<ClientAppLinks>({ bookingAppUrlTemplate: null, orderAppUrlTemplate: null })
  const [appLinksLoaded, setAppLinksLoaded] = useState(!location?.id)
  const [appLinksDirty, setAppLinksDirty] = useState(false)
  const userSelectedCustomer = useRef(false)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer>()
  const initialCustomerQuery = useQuery({
    queryKey: customersQueryKeys.detail(initialCustomerId ?? ''),
    queryFn: () => getCustomerRequest(initialCustomerId!),
    enabled: Boolean(initialCustomerId),
  })
  const locationCoaches = useQuery({
    queryKey: ['coaches', 'location', location?.id, 'location-default'],
    queryFn: () => getLocationCoachesRequest(location!.id),
    enabled: Boolean(isEditMode && location?.id),
  })
  const createMutation = useMutation({
    mutationFn: async (payload: CreateLocationPayload) => {
      const saved = await createLocationRequest(payload)
      await saveOrganizationBrandingDraft(saved.id, brandingDraft)
      if (appLinks.bookingAppUrlTemplate || appLinks.orderAppUrlTemplate) {
        await updateLocationClientAppLinksRequest(payload.customerId, saved.id, appLinks)
      }
      return saved
    },
    onSuccess: async (_saved, payload) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: locationsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: customersQueryKeys.detail(payload.customerId) }),
        queryClient.invalidateQueries({ queryKey: ['customer-detail-batch', payload.customerId] }),
      ])
      await onSaved()
    },
  })
  const updateMutation = useMutation({
    mutationFn: async (payload: UpdateLocationPayload) => {
      if (!location) throw new Error('Location is required.')

      const saved = await updateLocationRequest(location.id, payload)
      await saveOrganizationBrandingDraft(location.id, brandingDraft)
      if (appLinksLoaded) {
        const ownerCustomerId = location.parentId ?? customerId
        if (ownerCustomerId) await updateLocationClientAppLinksRequest(ownerCustomerId, location.id, appLinks)
      }
      return saved
    },
    onSuccess: async () => {
      const parentId = location?.parentId
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: locationsQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: classTypesQueryKeys.location(location?.id ?? '') }),
        queryClient.invalidateQueries({ queryKey: classSessionsQueryKeys.all }),
        location
          ? queryClient.invalidateQueries({ queryKey: locationsQueryKeys.detail(location.id) })
          : Promise.resolve(),
        parentId ? queryClient.invalidateQueries({ queryKey: customersQueryKeys.detail(parentId) }) : Promise.resolve(),
        parentId ? queryClient.invalidateQueries({ queryKey: ['customer-detail-batch', parentId] }) : Promise.resolve(),
      ])
      await onSaved()
    },
  })
  const activeMutation = isEditMode ? updateMutation : createMutation
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isDirty, isSubmitting, isValid },
  } = useForm<LocationFormValues>({
    resolver: zodResolver(locationFormSchema),
    mode: 'onChange',
    defaultValues: {
      name: location?.name ?? '',
      slug: location?.slug ?? '',
      customerId: initialCustomerId ?? '',
      phone: location?.phone ?? '',
      email: location?.email ?? '',
      timezone: location?.timezone ?? '',
      currency: location?.currency ?? '',
      street: location?.address?.street ?? '',
      suite: location?.address?.suite ?? '',
      city: location?.address?.city ?? '',
      stateId: location?.address?.stateId ?? '',
      zip: location?.address?.zip ?? '',
      countryId: location?.address?.countryId ?? '',
      description: location?.description ?? '',
      classReviewUrl: location?.classReviewUrl === undefined ? location?.googleReviewUrl ?? '' : location.classReviewUrl ?? '',
      orderReviewUrl: location?.orderReviewUrl === undefined ? location?.googleReviewUrl ?? '' : location.orderReviewUrl ?? '',
      defaultCoachId: location?.defaultCoachId ?? '',
      contactName: location?.contactName ?? '',
      contactPhone: location?.contactPhone ?? '',
      contactEmail: location?.contactEmail ?? '',
      websiteUrl: location?.websiteUrl ?? '',
      instagramUrl: location?.instagramUrl ?? '',
    },
  })
  const countryId = useWatch({ control, name: 'countryId' })
  const activeCustomerId = useWatch({ control, name: 'customerId' })
  const storefrontSlug = useWatch({ control, name: 'slug' })
  const stateItems = countryId
    ? State.getStatesOfCountry(countryId.toUpperCase())
        .map((state) => ({ value: state.isoCode, label: state.name }))
        .sort((a, b) => a.label.localeCompare(b.label))
    : []

  useEffect(() => {
    const parent = initialCustomerQuery.data
    if (!parent || userSelectedCustomer.current) return

    setSelectedCustomer(parent)
    setValue('customerId', parent.id, { shouldDirty: false, shouldValidate: true })
    if (!location?.timezone)
      setValue('timezone', parent.timezone ?? 'Europe/Paris', { shouldDirty: false, shouldValidate: true })
    if (!location?.currency)
      setValue('currency', parent.currency ?? 'EUR', { shouldDirty: false, shouldValidate: true })
    if (!location?.address?.countryId && parent.address?.countryId) {
      setValue('stateId', '', { shouldDirty: false })
      setValue('countryId', parent.address.countryId, { shouldDirty: false })
    }
  }, [initialCustomerQuery.data, location, setValue])

  useEffect(() => {
    setBrandingDraft({})
  }, [location?.id])

  useEffect(() => {
    let active = true
    if (!location?.id) {
      setAppLinksLoaded(true)
      return () => { active = false }
    }
    setAppLinksDirty(false)
    setAppLinks({ bookingAppUrlTemplate: null, orderAppUrlTemplate: null })
    setAppLinksLoaded(!activeCustomerId)
    if (!activeCustomerId) return () => { active = false }
    void getLocationClientAppLinksRequest(activeCustomerId, location.id).then((links) => {
      if (!active) return
      setAppLinks({
        bookingAppUrlTemplate: links.bookingAppUrlTemplate,
        orderAppUrlTemplate: links.orderAppUrlTemplate,
      })
      setAppLinksLoaded(true)
      setAppLinksDirty(false)
    }).catch(() => undefined)
    return () => { active = false }
  }, [location?.id, activeCustomerId])

  useEffect(() => {
    onDirtyChange?.(isDirty || Object.keys(brandingDraft).length > 0 || appLinksDirty)
  }, [isDirty, brandingDraft, appLinksDirty, onDirtyChange])

  const updateBrandingDraft = (kind: BrandingKind, value: File | null | undefined) => {
    setBrandingDraft((current) => {
      const next = { ...current }
      if (value === undefined) delete next[kind]
      else next[kind] = value
      return next
    })
  }

  const getCustomerOption = useCallback((customer: Customer) => ({ value: customer.id, label: customer.name }), [])

  const applyParentDefaults = (customer: Customer) => {
    userSelectedCustomer.current = true
    setSelectedCustomer(customer)
    setValue('timezone', customer.timezone ?? 'Europe/Paris', { shouldDirty: true, shouldValidate: true })
    setValue('currency', customer.currency ?? 'EUR', { shouldDirty: true, shouldValidate: true })
    if (customer.address?.countryId) {
      setValue('stateId', '', { shouldDirty: true })
      setValue('countryId', customer.address.countryId, { shouldDirty: true, shouldValidate: true })
    }
  }

  const submitForm = handleSubmit(async (values) => {
    const payload: CreateLocationPayload = {
      name: values.name.trim(),
      slug: values.slug?.trim() || undefined,
      customerId: values.customerId,
      phone: values.phone?.trim() || undefined,
      email: values.email?.trim() || undefined,
      timezone: values.timezone,
      currency: values.currency.toUpperCase(),
      description: values.description?.trim() || undefined,
      classReviewUrl: values.classReviewUrl?.trim() || null,
      orderReviewUrl: values.orderReviewUrl?.trim() || null,
      contactName: values.contactName?.trim() || undefined,
      contactPhone: values.contactPhone?.trim() || undefined,
      contactEmail: values.contactEmail?.trim() || undefined,
      websiteUrl: values.websiteUrl?.trim() || null,
      instagramUrl: values.instagramUrl?.trim() || null,
      address: {
        street: values.street.trim(),
        suite: values.suite?.trim() || undefined,
        city: values.city.trim(),
        stateId: values.stateId?.trim() || undefined,
        zip: values.zip.trim(),
        countryId: values.countryId.trim().toUpperCase(),
      },
    }

    if (isEditMode) {
      await updateMutation.mutateAsync({ ...payload, defaultCoachId: values.defaultCoachId || null })
      return
    }

    await createMutation.mutateAsync(payload)
  })

  const errorMessage = activeMutation.error instanceof Error ? activeMutation.error.message : undefined

  return (
    <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={submitForm}>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 py-2">
        <FieldGroup className="gap-4">
          <TextInput label="Location name" required error={errors.name?.message} {...register('name')} />
          <div>
            <TextInput label="Storefront URL slug" placeholder="clichy" error={errors.slug?.message} {...register('slug')} />
            {storefrontOrigin && (<p className="mt-1 text-xs text-muted-foreground">
              URL: {storefrontOrigin}/{selectedCustomer?.slug || 'customer'}/{storefrontSlug || location?.slug || 'location'}
            </p>)}
          </div>
          <Controller
            control={control}
            name="customerId"
            render={({ field, fieldState }) => (
              <SelectInputAsync
                label="Customer"
                placeholder="Select customer"
                required
                disabled={Boolean(customerId || location)}
                queryKey={[...customersQueryKeys.all, 'new-location']}
                queryFn={fetchLocationCustomerOptions}
                getOption={getCustomerOption}
                selectedItems={selectedCustomer ? [selectedCustomer] : []}
                loadingMessage="Loading customers..."
                errorMessage="Failed to load customers."
                emptyMessage="No customers found."
                error={fieldState.error?.message}
                value={field.value}
                onValueChange={(value) => field.onChange(String(value))}
                onSelectedItemsChange={(items) => {
                  if (items[0]) applyParentDefaults(items[0])
                }}
                onBlur={field.onBlur}
                name={field.name}
                ref={field.ref}
              />
            )}
          />
          <TextInput label="Email" type="email" error={errors.email?.message} {...register('email')} />
          <Controller
            control={control}
            name="phone"
            render={({ field, fieldState }) => (
              <PhoneInput
                label="Phone"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                error={fieldState.error?.message}
              />
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={control}
              name="timezone"
              render={({ field, fieldState }) => (
                <SelectInput
                  label="Timezone"
                  placeholder="Select timezone"
                  required
                  searchable
                  items={timezoneItems}
                  error={fieldState.error?.message}
                  value={field.value}
                  onValueChange={(value) => field.onChange(String(value))}
                  onBlur={field.onBlur}
                  name={field.name}
                  ref={field.ref}
                />
              )}
            />
            <Controller
              control={control}
              name="currency"
              render={({ field, fieldState }) => (
                <SelectInput
                  label="Currency"
                  placeholder="Select currency"
                  required
                  searchable
                  items={currencyItems}
                  error={fieldState.error?.message}
                  value={field.value}
                  onValueChange={(value) => field.onChange(String(value))}
                  onBlur={field.onBlur}
                  name={field.name}
                  ref={field.ref}
                />
              )}
            />
          </div>
          <TextInput label="Address" required error={errors.street?.message} {...register('street')} />
          <TextInput label="Address line 2" error={errors.suite?.message} {...register('suite')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="City" required error={errors.city?.message} {...register('city')} />
            <Controller
              control={control}
              name="stateId"
              render={({ field, fieldState }) => (
                <SelectInput
                  label="State / region"
                  placeholder={
                    !countryId
                      ? 'Select a country first'
                      : stateItems.length
                        ? 'Select state / region'
                        : 'No regions available'
                  }
                  autoComplete="new-password"
                  items={stateItems}
                  disabled={!countryId || stateItems.length === 0}
                  error={fieldState.error?.message}
                  value={field.value}
                  onValueChange={(value) => field.onChange(String(value))}
                  onBlur={field.onBlur}
                  name={field.name}
                  ref={field.ref}
                />
              )}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Zip code" required error={errors.zip?.message} {...register('zip')} />
            <Controller
              control={control}
              name="countryId"
              render={({ field, fieldState }) => (
                <CountrySelectInput
                  label="Country"
                  placeholder="Select country"
                  required
                  autoComplete="new-password"
                  error={fieldState.error?.message}
                  value={field.value}
                  onValueChange={(value) => {
                    if (value !== field.value) setValue('stateId', '', { shouldDirty: true })
                    field.onChange(value)
                  }}
                  onBlur={field.onBlur}
                  name={field.name}
                  ref={field.ref}
                />
              )}
            />
          </div>
          <TextInput label="Contact name" error={errors.contactName?.message} {...register('contactName')} />
          <Controller
            control={control}
            name="contactPhone"
            render={({ field, fieldState }) => (
              <PhoneInput
                label="Contact phone"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                error={fieldState.error?.message}
              />
            )}
          />
          <TextInput
            label="Contact email"
            type="email"
            error={errors.contactEmail?.message}
            {...register('contactEmail')}
          />
          <TextInput label="Description" error={errors.description?.message} {...register('description')} />
          <section className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="text-sm font-semibold">Online presence</h3>
              <p className="text-xs text-muted-foreground">Optional location-specific links. Leave blank to use the Customer links in emails.</p>
            </div>
            <TextInput label="Website URL" type="url" placeholder="https://example.com" error={errors.websiteUrl?.message} {...register('websiteUrl')} />
            <TextInput label="Instagram URL" type="url" placeholder="https://instagram.com/example" error={errors.instagramUrl?.message} {...register('instagramUrl')} />
          </section>
          <OrganizationBrandingFields
            organizationId={location?.id}
            logoAttachmentId={location?.logoAttachmentId}
            logoIconAttachmentId={location?.logoIconAttachmentId}
            draft={brandingDraft}
            onDraftChange={updateBrandingDraft}
          />
          <section className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="text-sm font-semibold">Client app links</h3>
              <p className="text-xs text-muted-foreground">Leave a location URL blank to use the customer default.</p>
            </div>
            <TextInput
              label="Planning app URL template"
              placeholder="https://example.com/planning?location={location-slug}"
              value={appLinks.bookingAppUrlTemplate ?? ''}
              onChange={(event) => { setAppLinksDirty(true); setAppLinks((current) => ({ ...current, bookingAppUrlTemplate: event.target.value || null })) }}
              disabled={!appLinksLoaded}
            />
            <TextInput
              label="Order app URL template"
              placeholder="https://example.com/store?location={location-slug}"
              value={appLinks.orderAppUrlTemplate ?? ''}
              onChange={(event) => { setAppLinksDirty(true); setAppLinks((current) => ({ ...current, orderAppUrlTemplate: event.target.value || null })) }}
              disabled={!appLinksLoaded}
            />
          </section>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              label="Class review link"
              type="url"
              placeholder="https://g.page/r/.../review"
              error={errors.classReviewUrl?.message}
              {...register('classReviewUrl')}
            />
            <TextInput
              label="Order review link"
              type="url"
              placeholder="https://g.page/r/.../review"
              error={errors.orderReviewUrl?.message}
              {...register('orderReviewUrl')}
            />
          </div>
          {isEditMode ? (
            <Controller
              control={control}
              name="defaultCoachId"
              render={({ field }) => (
                <div className="grid gap-1.5 text-sm font-medium">
                  <span>Default coach for new schedules</span>
                  <SelectInput
                    aria-label="Default coach for new schedules"
                    items={[
                      { value: '', label: 'No default coach' },
                      ...(locationCoaches.data ?? []).map((coach) => ({ value: coach.userId, label: coach.coachName })),
                    ]}
                    value={field.value ?? ''}
                    onValueChange={(value) => field.onChange(String(value ?? ''))}
                    isLoading={locationCoaches.isLoading}
                    loadingMessage="Loading instructors..."
                    emptyMessage={locationCoaches.isError ? 'Could not load instructors.' : 'No instructors assigned to this location.'}
                  />
                  <span className="text-xs font-normal text-muted-foreground">Only instructors assigned to this location are listed. New schedules use this coach, and future sessions still using the previous location default are updated when you change it.</span>
                </div>
              )}
            />
          ) : null}
        </FieldGroup>
      </div>

      <div className="mt-auto flex flex-col gap-3 px-7 py-6">
        <div className="flex justify-center gap-3">
          <Button type="button" variant="outline" size="lg" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={!isDirty || !isValid || isSubmitting} loading={isSubmitting}>
            {isEditMode ? 'Save location' : 'Add location'}
          </Button>
        </div>
        <FormError message={errorMessage} />
      </div>
    </form>
  )
}
