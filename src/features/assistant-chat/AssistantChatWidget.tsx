import { apiFetch } from '../../lib/api-fetch'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import ReactMarkdown from 'react-markdown'
import { io, type Socket } from 'socket.io-client'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { SpeechRecognition } from '@capgo/capacitor-speech-recognition'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useConnect } from '@/features/app/use-connect'
import { readSelectedOrgId } from '@/features/organizations/storage'
import { useAuth } from '@/providers/use-auth'
import { apiClient } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'

type ChatButton = { id: string; label: string }
type ChatAttachment = { id: string; name: string; mimeType: string; size: number }
type ChatMessage = {
  id: string
  role: 'USER' | 'ASSISTANT'
  content: string
  createdAt: number | null
  format?: 'plain' | 'markdown'
  buttons?: ChatButton[]
  selectOptions?: ChatButton[]
  attachments?: ChatAttachment[]
}
type ChatAck = {
  ok: boolean
  error?: string
  messages?: ChatMessage[]
  isTyping?: boolean
  appContext?: string
}

type FloatingPosition = { left: number; top: number }

const CHAT_POSITION_STORAGE_KEY = 'ayana.admin.assistant-chat.position.v1'
const CHAT_BUTTON_SIZE = 56
const CHAT_EDGE_GAP = 12

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api'

function socketUrl(): string {
  const configuredUrl = import.meta.env.VITE_SOCKET_URL
  if (configuredUrl) return configuredUrl
  return new URL(API_URL, window.location.origin).origin
}

function formatTime(timestamp: number | null): string {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp))
}

function clampChatPosition(position: FloatingPosition): FloatingPosition {
  const maxLeft = Math.max(CHAT_EDGE_GAP, window.innerWidth - CHAT_BUTTON_SIZE - CHAT_EDGE_GAP)
  const maxTop = Math.max(CHAT_EDGE_GAP, window.innerHeight - CHAT_BUTTON_SIZE - CHAT_EDGE_GAP)
  return {
    left: Math.min(maxLeft, Math.max(CHAT_EDGE_GAP, position.left)),
    top: Math.min(maxTop, Math.max(CHAT_EDGE_GAP, position.top)),
  }
}

function readChatPosition(): FloatingPosition {
  const fallback = clampChatPosition({
    left: window.innerWidth - CHAT_BUTTON_SIZE - 20,
    top: window.innerHeight - CHAT_BUTTON_SIZE - 20,
  })
  try {
    const saved = localStorage.getItem(CHAT_POSITION_STORAGE_KEY)
    if (!saved) return fallback
    const parsed = JSON.parse(saved) as Partial<FloatingPosition>
    if (typeof parsed.left !== 'number' || typeof parsed.top !== 'number') return fallback
    return clampChatPosition({ left: parsed.left, top: parsed.top })
  } catch {
    return fallback
  }
}

export function AssistantChatWidget({ organizationId, locationId }: { organizationId?: string; locationId?: string } = {}) {
  const isMobile = useIsMobile()
  const { token, logout } = useAuth()
  const { session } = useConnect()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<FloatingPosition>(() => readChatPosition())
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [draftAttachments, setDraftAttachments] = useState<ChatAttachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [typing, setTyping] = useState(false)
  const [appContext, setAppContext] = useState('')
  const [error, setError] = useState('')
  const [openDrawer, setOpenDrawer] = useState<HTMLElement | null>(null)
  const socketRef = useRef<Socket | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const voiceRecorderRef = useRef<MediaRecorder | null>(null)
  const voiceStreamRef = useRef<MediaStream | null>(null)
  const nativeVoiceListenersRef = useRef<PluginListenerHandle[]>([])
  const nativeVoiceTextRef = useRef('')
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startLeft: number
    startTop: number
    moved: boolean
  } | null>(null)
  const draggedRef = useRef(false)
  const selectedOrganizationId = organizationId ?? session?.orgId ?? readSelectedOrgId()
  const handleUnauthorized = useCallback(async () => {
    const refreshed = await apiClient.refreshSession()
    if (!refreshed && !apiClient.getAuthToken()) await logout()
  }, [logout])

  useEffect(() => {
    return () => {
      if (voiceRecorderRef.current?.state === 'recording') {
        voiceRecorderRef.current.onstop = null
        voiceRecorderRef.current.stop()
      }
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop())
      void SpeechRecognition.forceStop().catch(() => undefined)
      nativeVoiceListenersRef.current.forEach((listener) => { void listener.remove() })
      nativeVoiceListenersRef.current = []
    }
  }, [])

  useEffect(() => {
    const syncDrawer = () => {
      const drawers = document.querySelectorAll<HTMLElement>('[data-slot="drawer-content"][data-state="open"]')
      const topDrawer = drawers.item(drawers.length - 1) ?? null
      setOpenDrawer((current) => current === topDrawer ? current : topDrawer)
    }

    syncDrawer()
    const observer = new MutationObserver(syncDrawer)
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-state'],
    })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const clampAndSave = () => {
      setPosition((current) => {
        const next = clampChatPosition(current)
        try {
          localStorage.setItem(CHAT_POSITION_STORAGE_KEY, JSON.stringify(next))
        } catch {
          // The position still works for this page even when storage is unavailable.
        }
        return next
      })
    }
    window.addEventListener('resize', clampAndSave)
    return () => window.removeEventListener('resize', clampAndSave)
  }, [])

  useEffect(() => {
    if (!open || !token) return

    const socket = io(`${socketUrl()}/messaging`, {
      path: '/api/socket.io',
      auth: { token, organizationId: selectedOrganizationId, locationId, languageCode: apiClient.getCulture() },
      reconnection: true,
      transports: ['websocket', 'polling'],
    })
    socketRef.current = socket
    setConnecting(true)
    setConnected(false)
    setError('')

    socket.on('connect', () => {
      setConnected(true)
      setConnecting(false)
      socket.emit('chat:history', (response: ChatAck) => {
        if (!response?.ok) {
          setError(response?.error ?? 'Could not load your conversation.')
          return
        }
        setMessages(response.messages ?? [])
        setTyping(Boolean(response.isTyping))
      })
    })
    socket.on('chat:ready', (response: { appContext?: string }) => {
      if (response.appContext) setAppContext(response.appContext)
    })
    socket.on('chat:message', (message: ChatMessage) => {
      setMessages((current) => {
        const existingIndex = current.findIndex((item) => item.id === message.id)
        if (existingIndex < 0) return [...current, message]
        return current.map((item, index) => (index === existingIndex ? message : item))
      })
      setError('')
    })
    socket.on('chat:typing', (response: { isTyping?: boolean }) => setTyping(Boolean(response?.isTyping)))
    socket.on('chat:error', (response: { error?: string; unauthorized?: boolean }) => {
      setError(response?.error ?? 'Something went wrong. Please try again.')
      setTyping(false)
      if (response?.unauthorized) void handleUnauthorized()
    })
    socket.on('disconnect', () => {
      setConnected(false)
      setConnecting(false)
      setTyping(false)
    })
    socket.on('connect_error', (connectionError: Error) => {
      setConnected(false)
      setConnecting(false)
      if (connectionError.message === 'Unauthorized') {
        setError('Refreshing your session…')
        void handleUnauthorized()
      } else {
        setError('Could not connect to chat.')
      }
    })

    return () => {
      socket.removeAllListeners()
      socket.disconnect()
      if (socketRef.current === socket) socketRef.current = null
    }
  }, [handleUnauthorized, open, selectedOrganizationId, locationId, token])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, typing, open])

  const sendMessage = useCallback(
    (content: string) => {
      const normalized = content.trim()
      const socket = socketRef.current
      if ((!normalized && !draftAttachments.length) || !socket?.connected || typing || uploading) return

      setError('')
      socket.emit(
        'chat:send',
        {
          content: normalized,
          attachmentIds: draftAttachments.map((attachment) => attachment.id),
        },
        (response: ChatAck) => {
          if (!response?.ok) {
            setError(response?.error ?? 'Message could not be sent.')
            return
          }
          setDraft('')
          setDraftAttachments([])
        },
      )
    },
    [draftAttachments, typing, uploading],
  )

  const sendVoiceMessage = (content: string) => {
    const socket = socketRef.current
    if (!content.trim() || !socket?.connected) {
      setError('The transcription could not be sent. Reconnect and try again.')
      return
    }
    socket.emit('chat:send', { content: content.trim(), attachmentIds: [] }, (response: ChatAck) => {
      if (!response?.ok) setError(response?.error ?? 'The transcription could not be sent.')
    })
  }

  const transcribeVoice = async (blob: Blob) => {
    if (!blob.size || blob.size > 10 * 1024 * 1024) {
      setError('The recording must be shorter than 10 MB. Please try again.')
      setVoiceState('idle')
      return
    }
    setVoiceState('transcribing')
    setError('')
    const form = new FormData()
    const extension = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    form.append('audio', blob, `recording.${extension}`)
    const upload = (authToken: string) => apiFetch(`${API_URL}/messaging/web-chat/staff-transcribe`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}`, 'x-app-context': appContext },
      body: form,
    })
    try {
      let authToken = apiClient.getAuthToken() ?? token ?? ''
      let response = await upload(authToken)
      if (response.status === 401 && await apiClient.refreshSession()) {
        authToken = apiClient.getAuthToken() ?? ''
        if (authToken) response = await upload(authToken)
      }
      if (!response.ok) throw new Error('The voice message could not be transcribed. Please try again.')
      const result = await response.json() as { text?: string }
      if (!result.text?.trim()) throw new Error('The recording did not contain recognizable speech.')
      sendVoiceMessage(result.text)
    } catch (voiceError) {
      setError(voiceError instanceof Error ? voiceError.message : 'The voice message could not be transcribed.')
    } finally {
      setVoiceState('idle')
    }
  }

  const toggleVoice = async () => {
    if (voiceState === 'recording') {
      if (Capacitor.isNativePlatform()) {
        setVoiceState('transcribing')
        try {
          const beforeStop = await SpeechRecognition.getLastPartialResult().catch(() => ({ available: false, text: '' }))
          await SpeechRecognition.stop()
          const afterStop = await SpeechRecognition.getLastPartialResult().catch(() => ({ available: false, text: '' }))
          const text = nativeVoiceTextRef.current.trim() || afterStop.text?.trim() || beforeStop.text?.trim()
          if (!text) throw new Error('The recording did not contain recognizable speech.')
          sendVoiceMessage(text)
          setError('')
        } catch (voiceError) {
          setError(voiceError instanceof Error ? voiceError.message : 'The voice message could not be transcribed.')
        } finally {
          nativeVoiceListenersRef.current.forEach((listener) => { void listener.remove() })
          nativeVoiceListenersRef.current = []
          setVoiceState('idle')
        }
        return
      }
      if (voiceRecorderRef.current?.state === 'recording') voiceRecorderRef.current.stop()
      return
    }
    if (voiceState !== 'idle' || !connected || !appContext) return
    if (Capacitor.isNativePlatform()) {
      try {
        let permission = await SpeechRecognition.checkPermissions()
        if (permission.speechRecognition !== 'granted') permission = await SpeechRecognition.requestPermissions()
        if (permission.speechRecognition !== 'granted') throw new Error('Microphone permission was denied.')
        const { available } = await SpeechRecognition.available()
        if (!available) throw new Error('Speech recognition is unavailable on this device.')
        nativeVoiceTextRef.current = ''
        nativeVoiceListenersRef.current = [await SpeechRecognition.addListener('partialResults', (result) => {
          const text = result.accumulatedText?.trim()
            || [result.accumulated, result.matches?.[0]].filter(Boolean).join(' ').trim()
          if (text) nativeVoiceTextRef.current = text
        })]
        const culture = apiClient.getCulture().slice(0, 2).toLowerCase()
        const language = ({ fr: 'fr-FR', en: 'en-US', es: 'es-ES', it: 'it-IT' } as Record<string, string>)[culture] ?? 'en-US'
        await SpeechRecognition.start({ language, maxResults: 1, partialResults: true, addPunctuation: true, preferLegacyRecognizer: true })
        setError('')
        setVoiceState('recording')
      } catch (voiceError) {
        nativeVoiceListenersRef.current.forEach((listener) => { void listener.remove() })
        nativeVoiceListenersRef.current = []
        setError(voiceError instanceof Error ? voiceError.message : 'The recording could not start.')
        setVoiceState('idle')
      }
      return
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone access requires a supported browser and HTTPS.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
      voiceStreamRef.current = stream
      const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      voiceRecorderRef.current = recorder
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop())
        voiceStreamRef.current = null
        voiceRecorderRef.current = null
        setVoiceState('idle')
        setError('The recording failed. Please try again.')
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        voiceStreamRef.current = null
        voiceRecorderRef.current = null
        void transcribeVoice(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }))
      }
      recorder.start()
      setError('')
      setVoiceState('recording')
    } catch {
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop())
      voiceStreamRef.current = null
      setError('Microphone access was denied or the recording could not start.')
    }
  }

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length || !token) return
    const selected = Array.from(files)
    if (draftAttachments.length + selected.length > 5) {
      setError('You can attach up to 5 files to a message.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      selected.forEach((file) => form.append('files', file))
      const response = await apiFetch(`${API_URL}/messaging/web-chat/attachments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'x-app-context': 'ADMIN' },
        body: form,
      })
      if (response.status === 401) {
        const refreshed = await apiClient.refreshSession()
        if (!refreshed && !apiClient.getAuthToken()) await logout()
        throw new Error(
          refreshed ? 'Your session was refreshed. Please retry the upload.' : 'Your session expired. Sign in again.',
        )
      }
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(typeof payload?.message === 'string' ? payload.message : 'Files could not be uploaded.')
      }
      setDraftAttachments((current) => [...current, ...(Array.isArray(payload) ? payload : [])])
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Files could not be uploaded.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    sendMessage(draft)
  }

  const handleButtonPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: position.left,
      startTop: position.top,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handleButtonPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return
    drag.moved = true
    const next = clampChatPosition({ left: drag.startLeft + deltaX, top: drag.startTop + deltaY })
    setPosition(next)
  }

  const handleButtonPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (!drag.moved) return
    draggedRef.current = true
    const next = clampChatPosition({
      left: drag.startLeft + event.clientX - drag.startX,
      top: drag.startTop + event.clientY - drag.startY,
    })
    setPosition(next)
    try {
      localStorage.setItem(CHAT_POSITION_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Keep the moved position for this page even when storage is unavailable.
    }
  }

  const moveWithKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const step = event.shiftKey ? 40 : 16
    const next = clampChatPosition({
      left: position.left + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
      top: position.top + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0),
    })
    setPosition(next)
    try {
      localStorage.setItem(CHAT_POSITION_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Keep the moved position for this page even when storage is unavailable.
    }
  }

  const panelPosition = (() => {
    const panelWidth = Math.min(390, window.innerWidth - CHAT_EDGE_GAP * 2)
    const availableAbove = Math.max(0, position.top - CHAT_EDGE_GAP * 2)
    const availableBelow = Math.max(0, window.innerHeight - position.top - CHAT_BUTTON_SIZE - CHAT_EDGE_GAP * 2)
    const placeAbove = availableAbove >= availableBelow
    const panelHeight = Math.min(640, Math.max(180, placeAbove ? availableAbove : availableBelow))
    const left = Math.min(
      window.innerWidth - panelWidth - CHAT_EDGE_GAP,
      Math.max(CHAT_EDGE_GAP, position.left + CHAT_BUTTON_SIZE - panelWidth),
    )
    const top = placeAbove
      ? Math.max(CHAT_EDGE_GAP, position.top - panelHeight - CHAT_EDGE_GAP)
      : position.top + CHAT_BUTTON_SIZE + CHAT_EDGE_GAP
    return { left, top, width: panelWidth, height: panelHeight }
  })()

  if (!token) return null

  const widget = (
    <div className="pointer-events-none fixed inset-0 z-[80]">
      {open ? (
        <section
          aria-label="Ayana assistant chat"
          className={cn('pointer-events-auto fixed flex flex-col overflow-hidden border bg-background', isMobile ? 'rounded-none' : 'rounded-2xl shadow-2xl')}
          role="dialog"
          aria-modal={isMobile}
          style={isMobile
            ? { inset: 0, width: '100%', height: '100dvh' }
            : { left: panelPosition.left, top: panelPosition.top, width: panelPosition.width, height: panelPosition.height }}
        >
          <header className={cn('flex items-center justify-between border-b px-4 py-3', isMobile && 'pt-[calc(0.75rem+env(safe-area-inset-top))]')}>
            <div className="min-w-0">
              <h2 className="font-semibold">Ayana assistant</h2>
              <p className="text-xs text-muted-foreground">
                {appContext
                  ? `${appContext} context`
                  : connecting
                    ? 'Connecting…'
                    : connected
                      ? 'Connected'
                      : 'Offline'}
              </p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close chat" onClick={() => setOpen(false)}>
              <CloseIcon />
            </Button>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {!messages.length && !connecting ? (
              <div className="mx-auto mt-10 max-w-[260px] text-center text-sm text-muted-foreground">
                Ask Ayana a question or tell it what you would like to manage.
              </div>
            ) : null}
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn('flex flex-col gap-1', message.role === 'USER' ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[88%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap',
                    message.role === 'USER'
                      ? 'rounded-br-md bg-primary text-primary-foreground'
                      : 'rounded-bl-md bg-muted text-foreground',
                  )}
                >
                  {message.format === 'markdown' && message.role === 'ASSISTANT' ? (
                    <div className="[&_a]:underline [&_a]:underline-offset-2 [&_h1]:mb-2 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:mb-1 [&_h2]:font-semibold [&_li]:ml-4 [&_ol]:my-2 [&_ol]:list-decimal [&_p+p]:mt-2 [&_ul]:my-2 [&_ul]:list-disc">
                      <ReactMarkdown>{message.content}</ReactMarkdown>
                    </div>
                  ) : (
                    message.content
                  )}
                </div>
                {message.attachments?.length ? (
                  <div className="flex max-w-[95%] flex-col gap-2">
                    {message.attachments.map((attachment) => (
                      <ChatAttachmentPreview
                        key={attachment.id}
                        attachment={attachment}
                        token={token}
                        onUnauthorized={handleUnauthorized}
                      />
                    ))}
                  </div>
                ) : null}
                {message.selectOptions?.length ? (
                  <select
                    aria-label="Choose an option"
                    className="h-9 max-w-[95%] rounded-lg border bg-background px-3 text-sm text-foreground shadow-sm"
                    value={selectedOptions[message.id] ?? ''}
                    disabled={!connected || typing || Boolean(selectedOptions[message.id])}
                    onChange={(event) => {
                      const option = message.selectOptions?.find((item) => item.id === event.target.value)
                      if (!option) return
                      setSelectedOptions((current) => ({ ...current, [message.id]: option.id }))
                      sendMessage(option.label)
                    }}
                  >
                    <option value="" disabled>
                      Select an option…
                    </option>
                    {message.selectOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : null}
                {message.buttons?.length ? (
                  <div className="flex max-w-[95%] flex-wrap gap-1.5 pt-1">
                    {message.buttons.map((button) => (
                      <Button
                        key={button.id}
                        variant="outline"
                        size="sm"
                        className="h-auto min-h-7 rounded-full px-3 py-1 text-left whitespace-normal"
                        onClick={() => {
                          if (button.id.startsWith('link:')) {
                            window.open(button.id.slice(5), '_blank', 'noopener,noreferrer')
                          } else {
                            sendMessage(button.label)
                          }
                        }}
                        disabled={!connected || typing}
                      >
                        {button.label}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {message.createdAt ? (
                  <span className="px-1 text-[10px] text-muted-foreground">{formatTime(message.createdAt)}</span>
                ) : null}
              </div>
            ))}
            {typing ? (
              <div className="w-fit rounded-2xl rounded-bl-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <span className="flex gap-1">
                    <i className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.2s]" />
                    <i className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.1s]" />
                    <i className="size-1.5 animate-bounce rounded-full bg-current" />
                  </span>{' '}
                  Thinking
                </span>
              </div>
            ) : null}
            {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
            <div ref={bottomRef} />
          </div>

          <form className={cn('border-t p-3', isMobile && 'pb-[calc(0.75rem+env(safe-area-inset-bottom))]')} onSubmit={onSubmit}>
            {draftAttachments.length ? (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {draftAttachments.map((attachment) => (
                  <span
                    key={attachment.id}
                    className="flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
                  >
                    <span className="max-w-56 truncate">{attachment.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${attachment.name}`}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={async () => {
                        try {
                          const response = await apiFetch(
                            `${API_URL}/messaging/web-chat/attachments/${encodeURIComponent(attachment.id)}`,
                            {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${token}`, 'x-app-context': 'ADMIN' },
                            },
                          )
                          if (response.status === 401) {
                            handleUnauthorized()
                            return
                          }
                          if (!response.ok) throw new Error('Attachment could not be removed.')
                          setDraftAttachments((current) => current.filter((item) => item.id !== attachment.id))
                        } catch (removeError) {
                          setError(
                            removeError instanceof Error ? removeError.message : 'Attachment could not be removed.',
                          )
                        }
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                className="hidden"
                onChange={(event) => void uploadFiles(event.target.files)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Attach photos or PDF files"
                disabled={!connected || typing || uploading || draftAttachments.length >= 5}
                onClick={() => fileInputRef.current?.click()}
              >
                <AttachIcon />
              </Button>
              <Textarea
                aria-label="Write a message"
                className="max-h-32 min-h-10 resize-none text-sm"
                placeholder={connected ? 'Write a message…' : 'Connecting to chat…'}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    sendMessage(draft)
                  }
                }}
                disabled={!connected || typing || uploading}
                rows={1}
              />
              {voiceState !== 'idle' || (!draft.trim() && !draftAttachments.length) ? (
                <Button
                  type="button"
                  variant={voiceState === 'recording' ? 'destructive' : 'outline'}
                  size="icon"
                  aria-label={voiceState === 'recording' ? 'Stop recording and send' : voiceState === 'transcribing' ? 'Transcribing voice message' : 'Record a voice message'}
                  title={voiceState === 'recording' ? 'Stop and send' : 'Record a voice message'}
                  disabled={voiceState !== 'recording' && (!connected || !appContext || typing || uploading || voiceState === 'transcribing')}
                  onClick={() => void toggleVoice()}
                >
                  {voiceState === 'transcribing' ? '…' : <MicIcon recording={voiceState === 'recording'} />}
                </Button>
              ) : (
                <Button type="submit" size="icon" aria-label="Send message" disabled={!connected || typing || uploading}>
                  {uploading ? '…' : <SendIcon />}
                </Button>
              )}
            </div>
            <p className="mt-1.5 text-[10px] text-muted-foreground">
              Photos (JPEG, PNG, WebP) or PDF · max 10 MB each, 5 per message
            </p>
            <p className="text-[10px] text-muted-foreground">Enter to send · Shift+Enter for a new line</p>
          </form>
        </section>
      ) : null}

      {(!open || !isMobile) && <Button
        size="icon-lg"
        className="pointer-events-auto fixed size-14 touch-none rounded-full shadow-lg cursor-grab active:cursor-grabbing"
        aria-label={open ? 'Close assistant chat' : 'Open assistant chat'}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
        aria-expanded={open}
        title="Drag to move the assistant. Alt + arrow keys also move it."
        style={{ left: position.left, top: position.top }}
        onPointerDown={handleButtonPointerDown}
        onPointerMove={handleButtonPointerMove}
        onPointerUp={handleButtonPointerUp}
        onPointerCancel={handleButtonPointerUp}
        onKeyDown={moveWithKeyboard}
        onClick={() => {
          if (draggedRef.current) {
            draggedRef.current = false
            return
          }
          setOpen((value) => !value)
        }}
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </Button>}
    </div>
  )

  // Vaul makes the rest of the page inert while a drawer is open. Keeping the
  // widget inside the top drawer lets the chat remain clickable and focusable.
  return openDrawer ? createPortal(widget, openDrawer) : widget
}

function ChatIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-6" stroke="currentColor" strokeWidth="1.8">
      <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3.3A7.4 7.4 0 0 1 4.5 11.5 7.5 7.5 0 0 1 12 4a7.5 7.5 0 0 1 8 7.5Z" />
      <path d="M8.5 11.5h7M8.5 14.5h4" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="m21 3-7.2 18-3.9-7.9L2 9.2 21 3Z" />
      <path d="M9.9 13.1 21 3" />
    </svg>
  )
}

function AttachIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="m20.5 11.5-8.9 8.9a5 5 0 0 1-7.1-7.1l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7l-9.2 9.2a1.7 1.7 0 0 1-2.4-2.4l8.5-8.5" />
    </svg>
  )
}

function MicIcon({ recording }: { recording: boolean }) {
  return recording ? <span aria-hidden="true" className="size-3 rounded-sm bg-current" /> : (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8" />
    </svg>
  )
}

function ChatAttachmentPreview({
  attachment,
  token,
  onUnauthorized,
}: {
  attachment: ChatAttachment
  token: string
  onUnauthorized: () => void
}) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let objectUrl = ''
    let cancelled = false
    apiFetch(`${API_URL}/messaging/web-chat/attachments/${encodeURIComponent(attachment.id)}/content`, {
      headers: { Authorization: `Bearer ${token}`, 'x-app-context': 'ADMIN' },
    })
      .then(async (response) => {
        if (response.status === 401) {
          onUnauthorized()
          throw new Error('Unauthorized')
        }
        if (!response.ok) throw new Error('Unable to load attachment')
        return response.blob()
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (!cancelled) setUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachment.id, onUnauthorized, token])

  if (failed) return <span className="rounded-lg bg-muted px-3 py-2 text-xs">{attachment.name}</span>
  if (!url)
    return (
      <span className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Loading {attachment.name}…</span>
    )
  if (attachment.mimeType.startsWith('image/')) {
    return <img src={url} alt={attachment.name} className="max-h-56 max-w-full rounded-lg object-contain" />
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="max-w-full truncate rounded-lg bg-muted px-3 py-2 text-xs underline underline-offset-2"
    >
      {attachment.name} · Open PDF
    </a>
  )
}
