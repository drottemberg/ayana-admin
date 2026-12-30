import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cva } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/utils/date-utils'
import { FieldDescription } from '@/components/ui/field'

const messageVariants = cva('max-w-full whitespace-pre-wrap break-words rounded-lg px-4 py-3 text-sm leading-relaxed sm:max-w-4/5', {
  variants: {
    tone: {
      incoming: 'bg-muted',
      outgoing: 'bg-primary text-primary-foreground',
      assistant: 'border border-border bg-card',
      private: 'w-full border border-dashed bg-muted/40 sm:max-w-full',
    },
  },
})

export function ConversationMessage({ name, date, tone = 'incoming', children }: {
  name: string
  date?: string
  tone?: 'incoming' | 'outgoing' | 'assistant' | 'private'
  children: ReactNode
}) {
  const right = tone === 'outgoing' || tone === 'assistant'
  return (
    <article className={cn('flex min-w-0 flex-col gap-1', right ? 'items-end' : 'items-start')}>
      <FieldDescription>{name}{date && <time dateTime={date}> · {formatDateTime(date)}</time>}</FieldDescription>
      <div className={messageVariants({ tone })}>{children}</div>
    </article>
  )
}

export function ConversationEvent({ date, children }: { date: string; children: ReactNode }) {
  return <div className="flex justify-center">
    <FieldDescription>{children} · <time dateTime={date}>{formatDateTime(date)}</time></FieldDescription>
  </div>
}

export function ConversationHistory({ label, children }: { label: string; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)

  useLayoutEffect(() => {
    const element = viewport.current
    if (!element) return
    const scrollToLatest = () => {
      if (followLatest.current) element.scrollTop = element.scrollHeight
    }
    scrollToLatest()
    const observer = new ResizeObserver(scrollToLatest)
    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    return () => observer.disconnect()
  }, [])

  return <div ref={viewport} role="log" aria-label={label} tabIndex={0}
    className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-ring"
    onScroll={event => {
      const element = event.currentTarget
      followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight <= 24
    }}>
    <div className="flex flex-col gap-4">{children}</div>
  </div>
}
