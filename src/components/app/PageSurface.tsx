import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export function PageSurface({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('ayana-one-page-surface', className)} {...props} />
}
