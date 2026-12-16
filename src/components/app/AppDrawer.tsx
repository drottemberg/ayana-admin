import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/use-mobile'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type AppDrawerRef = {
  open: () => void
  close: () => void
  toggle: () => void
}

type AppDrawerChildrenContext = {
  containerRef: React.RefObject<HTMLDivElement | null>
}

type AppDrawerProps = {
  title?: React.ReactNode
  description?: React.ReactNode
  header?: React.ReactNode
  showHeader?: boolean
  showBackButton?: boolean
  onBack?: () => void
  children: React.ReactNode | ((context: AppDrawerChildrenContext) => React.ReactNode)
  open?: boolean
  dismissible?: boolean
  onOpenChange?: (open: boolean) => void
  direction?: 'left' | 'right'
  contentClassName?: string
  headerClassName?: string
}

export const AppDrawer = forwardRef<AppDrawerRef, AppDrawerProps>(function AppDrawer(
  {
    title,
    description,
    header,
    showHeader = true,
    showBackButton,
    onBack,
    children,
    open,
    dismissible,
    onOpenChange,
    direction = 'right',
    contentClassName,
    headerClassName,
  },
  ref,
) {
  const [internalOpen, setInternalOpen] = useState(false)
  const [keyboardViewport, setKeyboardViewport] = useState<{ bottom: number; height: number } | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const isMobile = useIsMobile()
  const isControlled = open !== undefined
  const isOpen = open ?? internalOpen

  useEffect(() => {
    if (!isOpen || !isMobile || !window.visualViewport) return
    const viewport = window.visualViewport
    const update = () => {
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      setKeyboardViewport(bottom > 120 ? { bottom, height: viewport.height } : null)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    let blurTimeout: number | undefined
    const onFocusOut = () => {
      window.clearTimeout(blurTimeout)
      blurTimeout = window.setTimeout(update, 350)
    }
    document.addEventListener('focusout', onFocusOut)
    return () => {
      window.clearTimeout(blurTimeout)
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [isMobile, isOpen])

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setInternalOpen(nextOpen)
      }

      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange],
  )

  useImperativeHandle(
    ref,
    () => ({
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen(!isOpen),
    }),
    [isOpen, setOpen],
  )

  return (
    <Drawer direction={isMobile ? 'bottom' : direction} fixed={isMobile} open={isOpen} onOpenChange={setOpen} dismissible={dismissible}>
      <DrawerContent
        ref={containerRef}
        data-app-drawer
        data-keyboard-visible={keyboardViewport ? 'true' : undefined}
        style={keyboardViewport ? {
          '--ayana-keyboard-bottom': `${keyboardViewport.bottom}px`,
          '--ayana-keyboard-height': `${keyboardViewport.height}px`,
        } as CSSProperties : undefined}
        className={cn('w-full', contentClassName)}
      >
        {showHeader
          ? (header ?? (
              <DrawerHeader className={cn('p-5', headerClassName)}>
                <div className="relative flex min-h-8 items-center justify-center md:justify-start">
                  {showBackButton ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 left-0 -translate-y-1/2 md:static md:translate-y-0"
                      onClick={onBack}
                      aria-label="Go back"
                    >
                      <span aria-hidden="true">←</span>
                    </Button>
                  ) : null}
                  {title ? <DrawerTitle className="px-10 text-center md:px-0 md:text-left">{title}</DrawerTitle> : null}
                </div>
                <DrawerDescription className={description ? undefined : 'sr-only'}>
                  {description ?? (typeof title === 'string' ? `Drawer for ${title}` : 'Drawer')}
                </DrawerDescription>
              </DrawerHeader>
            ))
          : null}
        {typeof children === 'function' ? children({ containerRef }) : children}
      </DrawerContent>
    </Drawer>
  )
})
