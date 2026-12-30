import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { getTicketAttachmentRequest } from '../api'
import { t } from '../i18n'
import type { TicketAttachment } from '../types'

export function TicketAttachmentLink({ issueId, file }: { issueId: string; file: TicketAttachment }) {
  const download = useMutation({
    mutationFn: () => getTicketAttachmentRequest(issueId, file.id),
    onSuccess: blob => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = file.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    },
    onError: () => toast.error(t('Could not download attachment.')),
  })
  return <div><Button variant="link" size="sm" loading={download.isPending} onClick={() => download.mutate()}>
    {file.name}
  </Button></div>
}
