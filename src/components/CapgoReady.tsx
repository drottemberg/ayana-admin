import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater, type BundleInfo } from '@capgo/capacitor-updater'

export function CapgoReady() {
  const [bundle, setBundle] = useState<BundleInfo | null>(null)
  const [installing, setInstalling] = useState(false)
  const [failed, setFailed] = useState(false)
  const dismissedBundleId = useRef<string | null>(null)
  const french = navigator.language.startsWith('fr')

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    void CapacitorUpdater.notifyAppReady().catch((error: unknown) => {
      console.error('[Capgo] Failed to confirm app startup:', error)
    })

    let disposed = false
    let removeListener: (() => void) | null = null
    const showBundle = (next: BundleInfo | null) => {
      if (!disposed && next?.id && next.id !== 'builtin' && next.id !== 'unknown' && next.id !== dismissedBundleId.current) setBundle(next)
    }
    void (async () => {
      const { enabled } = await CapacitorUpdater.isAutoUpdateEnabled()
      if (!enabled || disposed) return
      const listener = await CapacitorUpdater.addListener('updaterEvent', (event) => {
        if (event.type === 'updateAvailable') showBundle(event.data.bundle)
      })
      if (disposed) { await listener.remove(); return }
      removeListener = () => { void listener.remove() }
      showBundle(await CapacitorUpdater.getNextBundle())
    })().catch((error: unknown) => {
      console.error('[Capgo] Failed to check pending update:', error)
    })

    return () => {
      disposed = true
      removeListener?.()
    }
  }, [])

  if (!Capacitor.isNativePlatform() || !bundle) return null

  const install = () => {
    setInstalling(true)
    setFailed(false)
    void CapacitorUpdater.set({ id: bundle.id }).catch((error: unknown) => {
      console.error('[Capgo] Failed to install update:', error)
      setInstalling(false)
      setFailed(true)
    })
  }

  return <aside role="status" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-[100] mx-auto max-w-md rounded-2xl bg-slate-950 p-4 text-white shadow-2xl">
    <p className="text-sm font-semibold">{french ? 'Mise à jour de l’app prête' : 'App update ready'}</p>
    {failed && <p className="mt-2 text-sm text-red-200">{french ? 'Installation impossible. Réessaie.' : 'Installation failed. Try again.'}</p>}
    <div className="mt-3 flex items-center gap-3">
      <button type="button" disabled={installing} onClick={install} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60">
        {installing ? (french ? 'Installation…' : 'Installing…') : (french ? 'Mettre à jour' : 'Update now')}
      </button>
      <button type="button" disabled={installing} onClick={() => { dismissedBundleId.current = bundle.id; setBundle(null) }} className="px-2 py-2 text-sm text-white/80 disabled:opacity-60">
        {french ? 'Plus tard' : 'Later'}
      </button>
    </div>
  </aside>
}
