import { useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormError } from '@/components/form-error'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription } from '@/components/ui/field'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { t } from '../i18n'
import type { updateAiSupportIssueRequest } from '../api'

const schema = z.object({
  reply: z.string().trim().max(5000),
  note: z.string().trim().max(5000),
})
type Values = z.infer<typeof schema>
type Mode = keyof Values

export function TicketComposer({ email, saving, save }: {
  email: string | null
  saving: boolean
  save: (patch: Parameters<typeof updateAiSupportIssueRequest>[1]) => Promise<boolean>
}) {
  const { register, handleSubmit, control, resetField, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { reply: '', note: '' },
  })
  const [params, setParams] = useSearchParams()
  const active: Mode = params.get('compose') === 'note' ? 'note' : 'reply'
  const messageText = useWatch({ control, name: active })
  const privateNote = active === 'note'
  const labels = { reply: t('Reply to client'), note: t('Internal note') }
  const placeholders = { reply: t('Write your reply'), note: t('Write a private note') }
  return <form onSubmit={handleSubmit(async values => {
    const message = values[active]
    if (!message || saving) return
    const saved = await save(privateNote ? { note: message } : { resolutionMessage: message })
    if (saved) {
      resetField(active)
    }
  })}>
    <Field>
        <Tabs value={active} onValueChange={value => {
          const next = new URLSearchParams(params)
          if (value === 'note') next.set('compose', 'note')
          else next.delete('compose')
          setParams(next, { replace: true, preventScrollReset: true })
        }}>
          <TabsList variant="line" aria-label={t('Message type')}>
            <TabsTrigger value="reply" disabled={saving}>{labels.reply}</TabsTrigger>
            <TabsTrigger value="note" disabled={saving}>{labels.note}</TabsTrigger>
          </TabsList>
        </Tabs>
      <Textarea className="max-h-32 overflow-y-auto" key={active} id="ticket-message" rows={4} maxLength={5000} aria-label={labels[active]}
        placeholder={placeholders[active]} readOnly={saving} {...register(active)} />
      <FormError message={errors[active]?.message} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldDescription>{privateNote ? t('Visible to staff only') : email || t('No email address on file')}</FieldDescription>
        <div className="flex gap-2">
          <Button type="submit" disabled={saving || !messageText.trim() || (!privateNote && !email)}>
            {privateNote ? t('Add note') : t('Send reply')}
          </Button>
        </div>
      </div>
    </Field>
  </form>
}
