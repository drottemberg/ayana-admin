import { NO_VALUE_STR } from '@/constants'
import { formatPhoneNumber, normalizePhone } from '@/lib/phone'

export function PhoneLink({ phone }: { phone?: string | null }) {
  if (!phone?.trim()) return NO_VALUE_STR

  const number = normalizePhone(phone)
  const label = formatPhoneNumber(phone)
  if (!/\d/.test(number)) return label

  return <a href={`tel:${number}`} className="underline-offset-2 hover:underline focus-visible:underline">{label}</a>
}
