import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import type { ReceivedGift } from '@/types/client-contract'

export function GiftActivityBadge({ gift, direction = 'from' }: { gift: ReceivedGift; direction?: 'from' | 'to' }) {
  const userId = direction === 'to' ? gift.recipientUserId : gift.senderUserId
  const name = direction === 'to'
    ? gift.recipientName || gift.recipientEmail || 'Recipient'
    : gift.senderName

  return (
    <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-800">
      {direction === 'to' ? 'Transfer to ' : 'Gift from '}
      {userId
        ? <Link to={`/users/${encodeURIComponent(userId)}`} className="underline underline-offset-2 hover:text-rose-950">{name}</Link>
        : name}
    </Badge>
  )
}
