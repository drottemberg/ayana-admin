import { zodResolver } from '@hookform/resolvers/zod'
import Mail02Icon from '@hugeicons/core-free-icons/Mail02Icon'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { AppDrawer } from '@/components/app/AppDrawer'
import { RelatedEntityModule } from '@/components/app/detail-page-layout'
import { FormError } from '@/components/form-error'
import { Button } from '@/components/ui/button'
import { FieldGroup, FieldDescription } from '@/components/ui/field'
import { TextInput } from '@/components/ui/text-input'
import { useDetailQuery } from '@/lib/query-hooks'
import {
  customerSettingsQueryKeys,
  getCustomerEmailSettingsRequest,
  updateCustomerEmailSettingsRequest,
  type CustomerEmailSettings,
} from '../customer-settings-api'
import { emailSettingsText as t } from '../email-settings-i18n'

const schema = z.object({
  emailFromName: z.string().trim().max(120, t('Invalid name')).refine(
    value => !/[<>\p{Cc}]/u.test(value), t('Invalid name'),
  ),
  replyEmail: z.string().trim().max(254, t('Invalid email')).refine(
    value => !value || z.string().email().safeParse(value).success, t('Invalid email'),
  ),
})
type Values = z.infer<typeof schema>
type EmailRow = CustomerEmailSettings & { id: string }
const columns: ColumnDef<EmailRow>[] = [
  { accessorKey: 'emailFromName', header: t('Sender name'), cell: ({ row }) => row.original.emailFromName || row.original.defaultName },
  { accessorKey: 'replyEmail', header: t('Reply email'), cell: ({ row }) => row.original.replyEmail || row.original.defaultReplyEmail || t('No override') },
]

export function CustomerEmailSettingsModule({ customerId }: { customerId: string }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const edit = () => setOpen(true)
  const key = [...customerSettingsQueryKeys.customer(customerId), 'email-settings'] as const
  const settings = useDetailQuery({
    queryKey: key,
    queryFn: () => getCustomerEmailSettingsRequest(customerId),
    enabled: open,
  })
  return <>
    <RelatedEntityModule<EmailRow>
      id="module-email-settings"
      title={t('Email sending')}
      icon={Mail02Icon}
      action={{ label: t('Edit email settings'), onClick: edit }}
      queryKey={[...key, 'table']}
      loadData={async () => {
        const config = await getCustomerEmailSettingsRequest(customerId)
        client.setQueryData(key, config)
        return { items: [{ ...config, id: customerId }], count: 1, pageCount: 1 }
      }}
      tableKey="customer.settings.email-settings"
      columns={columns}
      getRowCommands={() => [{ label: t('Edit'), onClick: edit }]}
      loadingMessage={t('Loading')}
      emptyMessage={t('Load failed')}
      errorMessage={t('Load failed')}
      pageSize={1}
    />
    <AppDrawer title={t('Edit email settings')} open={open} onOpenChange={setOpen}>
      {open && settings.data ? <CustomerEmailForm key={customerId} customerId={customerId}
        settings={settings.data} close={() => setOpen(false)} /> : null}
      {settings.isPending && <FieldDescription>{t('Loading')}</FieldDescription>}
      {settings.isError && <FormError message={t('Load failed')} button={{ name: t('Edit'), onClick: () => void settings.refetch() }} />}
    </AppDrawer>
  </>
}

function CustomerEmailForm({ customerId, settings, close }: {
  customerId: string
  settings: CustomerEmailSettings
  close: () => void
}) {
  const client = useQueryClient()
  const { register, handleSubmit, formState: { errors, isDirty } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { emailFromName: settings.emailFromName ?? '', replyEmail: settings.replyEmail ?? '' },
  })
  const mutation = useMutation({
    mutationFn: (values: Values) => updateCustomerEmailSettingsRequest(customerId, {
      emailFromName: values.emailFromName || null,
      replyEmail: values.replyEmail || null,
    }),
    onSuccess: async saved => {
      const key = [...customerSettingsQueryKeys.customer(customerId), 'email-settings']
      client.setQueryData(key, { ...settings, ...saved })
      await client.invalidateQueries({ queryKey: [...key, 'table'] })
      toast.success(t('Saved'))
      close()
    },
  })
  return <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit(values => mutation.mutate(values))}>
    <FieldGroup className="min-h-0 flex-1 overflow-y-auto p-5">
      <TextInput label={t('Sender name')} placeholder={settings.defaultName} maxLength={120}
        error={errors.emailFromName?.message} {...register('emailFromName')} />
      <TextInput label={t('Reply email')} type="email" placeholder={settings.defaultReplyEmail || t('No override')}
        maxLength={254} error={errors.replyEmail?.message} {...register('replyEmail')} />
      <FieldDescription>{t('Defaults')}</FieldDescription>
      <FormError message={mutation.isError ? mutation.error.message || t('Save failed') : undefined} />
    </FieldGroup>
    <div className="flex justify-end gap-2 border-t p-5">
      <Button type="button" variant="outline" disabled={mutation.isPending} onClick={close}>{t('Cancel')}</Button>
      <Button type="submit" disabled={!isDirty || mutation.isPending} loading={mutation.isPending}>{t('Save changes')}</Button>
    </div>
  </form>
}
