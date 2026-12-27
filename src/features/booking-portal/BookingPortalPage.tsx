import { apiFetch } from '../../lib/api-fetch'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { BrowserRouter, Route, Routes, useParams, useSearchParams } from 'react-router-dom'
import { PhoneInput } from '@/components/ui/phone-input'
import { validatePhone } from '@/lib/phone'
import { createPublicAccessLink, type PublicAccessChannel } from '@/lib/public-access'
import './i18n'
import './booking-portal.css'
import '../public-luna-theme.css'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api'

type ClassSession = {
  id: string
  classTypeId: string
  name: string
  category?: string | null
  description?: string | null
  conditions?: string | null
  minimumParticipants?: number | null
  duration: number
  creditCost: number
  startTime: string
  endTime: string
  localDate: string
  localStartTime: string
  localEndTime: string
  timezone: string
  coachName?: string | null
  coachLanguages?: string[]
  coachImageUrl?: string | null
  capacity: number
  bookedCount: number
  availableSpots: number
  isWaitlist: boolean
  egymAvailable?: boolean
}

type ClassProductOffer = {
  id: string
  name: string
  description?: string | null
  kind: 'REQUIRED' | 'RECOMMENDED'
  category?: string | null
  currency: string
  variants: Array<{ id: string; label: string; price: number }>
  orderUrl: string
}

type Schedule = {
  customer: { name: string; slug: string; logoUrl?: string | null; logoIconUrl?: string | null }
  location: {
    name: string
    slug: string
    timezone: string
    whatsappNumber?: string | null
    telegramBotUsername?: string | null
    paymentMethods?: { online: boolean; terminal: boolean }
    cancellationPolicy: {
      lateCancelWindowHours: number
      lateCancelPenaltyCredits: number
      lateCancelPenaltyAmount: number | null
      noShowPenaltyCredits: number
      noShowPenaltyAmount: number | null
    }
  }
  sessions: ClassSession[]
}

type MemberState = {
  token: string
  identity: { firstName?: string | null; lastName?: string | null; phone?: string | null; email?: string | null; emailVerified?: boolean; language?: string | null }
  creditBalance: number
  hasUnlimitedContract: boolean
  classCreditBalances?: Record<string, { credits: number; unlimited: boolean }>
  bookedSessionIds: string[]
  bookings: Array<{ bookingId: string; sessionId: string; status: 'CONFIRMED' | 'WAITLISTED' }>
}

type BookingResult = { bookingId: string; status: 'CONFIRMED' | 'WAITLISTED'; creditBalance: number; shortMessage: string; relatedProducts?: ClassProductOffer[] }
type EgymBookingResult = { bookingId: string; status: 'CONFIRMED'; sessionToken?: string; code?: string }
type EgymValidationResult = {
  valid: true
  sessionToken?: string
  member?: Omit<MemberState, 'token'>
  accountToken?: string
  refreshToken?: string
  code?: string
  message?: string | string[]
}
type EgymMemberPayload = Partial<MemberState> & { message?: string | string[] }
type PricingOffer = {
  category?: { id: string; name: string } | null
  id: string
  name: string
  description?: string | null
  type: string
  price: number
  originalPrice?: number
  discountPercent?: number
  discountAmount?: number
  partnershipName?: string
  currency: string
  creditsTotal?: number | null
  creditsPerPeriod?: number | null
  creditsRefreshInterval?: string | null
  validityDays?: number | null
  billingInterval?: string | null
  minimumCommitmentMonths?: number | null
  perks?: string[] | null
}
type TerminalOfferOrder = { orderId: string; cancellationToken: string; shortCode?: string }
type CancellationQuote = {
  bookingStatus: 'CONFIRMED' | 'WAITLISTED'
  isLate: boolean
  lateCancelWindowHours: number
  classCreditCost: number
  penaltyCredits: number
  bookingCreditsRetained: number
  creditsToReturn: number
  extraPenaltyCredits: number
  penaltyAmount: number
  currency: string
  canCancel: boolean
}

function sessionKey(customerSlug: string, locationSlug: string) {
  return `ayana-booking-session:${customerSlug}:${locationSlug}`
}

type BookingGuestDraft = { firstName: string; lastName: string; phone: string; email: string }
type AccessModalState = {
  view: 'choose' | 'email' | 'code'
  state: Record<string, unknown>
  email: string
  verificationId?: string
}

function guestDraftKey(customerSlug: string, locationSlug: string) {
  return `ayana-booking-guest:${customerSlug}:${locationSlug}`
}

function readGuestDraft(customerSlug: string, locationSlug: string): BookingGuestDraft {
  try {
    const saved = localStorage.getItem(guestDraftKey(customerSlug, locationSlug))
    if (saved) {
      const draft = JSON.parse(saved) as Partial<BookingGuestDraft>
      return {
        firstName: typeof draft.firstName === 'string' ? draft.firstName : '',
        lastName: typeof draft.lastName === 'string' ? draft.lastName : '',
        phone: typeof draft.phone === 'string' ? draft.phone : '',
        email: typeof draft.email === 'string' ? draft.email : '',
      }
    }
  } catch { /* allow guest checkout when browser storage is unavailable */ }
  return { firstName: '', lastName: '', phone: '', email: '' }
}

function saveGuestDraft(customerSlug: string, locationSlug: string, draft: BookingGuestDraft) {
  try { localStorage.setItem(guestDraftKey(customerSlug, locationSlug), JSON.stringify(draft)) } catch { /* checkout remains usable without browser storage */ }
}

function readSession(customerSlug: string, locationSlug: string): MemberState | null {
  try {
    const stored = localStorage.getItem(sessionKey(customerSlug, locationSlug))
    return stored ? JSON.parse(stored) as MemberState : null
  } catch { return null }
}

function responseMessage(payload: { message?: string | string[] }, fallback: string) {
  return Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || fallback
}

function scheduleDates(timezone?: string) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const today = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const start = new Date(`${today.year}-${today.month}-${today.day}T12:00:00Z`)
  return Array.from({ length: 22 }, (_, index) => {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  })
}

const coachLanguageFlags: Record<string, string> = {
  ar: '🇸🇦', bg: '🇧🇬', bn: '🇧🇩', ca: '🏴', cs: '🇨🇿', da: '🇩🇰', de: '🇩🇪', el: '🇬🇷', en: '🇬🇧',
  es: '🇪🇸', et: '🇪🇪', fa: '🇮🇷', fi: '🇫🇮', fr: '🇫🇷', he: '🇮🇱', hi: '🇮🇳', hr: '🇭🇷', hu: '🇭🇺',
  id: '🇮🇩', it: '🇮🇹', ja: '🇯🇵', ko: '🇰🇷', lt: '🇱🇹', lv: '🇱🇻', ms: '🇲🇾', nl: '🇳🇱', no: '🇳🇴',
  pl: '🇵🇱', pt: '🇵🇹', ro: '🇷🇴', ru: '🇷🇺', sk: '🇸🇰', sl: '🇸🇮', sr: '🇷🇸', sv: '🇸🇪', sw: '🇹🇿',
  ta: '🇱🇰', th: '🇹🇭', tr: '🇹🇷', uk: '🇺🇦', ur: '🇵🇰', vi: '🇻🇳', zh: '🇨🇳',
}

const coachAvatarPalette = [
  { background: '#fbe6dc', color: '#97401e' },
  { background: '#e5ecdf', color: '#405b38' },
  { background: '#f0eaf6', color: '#72618d' },
  { background: '#f5ecd5', color: '#806320' },
  { background: '#e7eff1', color: '#55727c' },
]

function coachInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean)[0]?.slice(0, 2).toLocaleUpperCase() || '?'
}

function BookingCoach({ name, languages, imageUrl, duration }: { name?: string | null; languages?: string[]; imageUrl?: string | null; duration: number }) {
  const [imageFailed, setImageFailed] = useState(false)
  const firstName = name?.trim().split(/\s+/).filter(Boolean)[0] ?? name
  const codes = [...new Set((languages ?? []).map((code) => code.trim().toLowerCase()).filter(Boolean))]
  if (!name) return <p className="ayana-session-meta">{duration} min</p>
  let hash = 0
  for (const character of (firstName ?? name).toLocaleLowerCase()) hash = (hash * 31 + character.charCodeAt(0)) | 0
  const avatar = coachAvatarPalette[Math.abs(hash) % coachAvatarPalette.length]
  return <div className="ayana-coach-details">
    {imageUrl && !imageFailed
      ? <img className="ayana-coach-avatar" src={imageUrl} alt="" aria-hidden="true" onError={() => setImageFailed(true)} />
      : <span className="ayana-coach-avatar ayana-coach-avatar-fallback" style={{ backgroundColor: avatar.background, color: avatar.color }} aria-hidden="true">{coachInitials(name)}</span>}
    <div className="ayana-coach-details-copy">
      <div className="ayana-coach-name-line">
        <span className="ayana-coach-name">{firstName}</span>
        <span className="ayana-coach-language-flags">{codes.map((code) => <span key={code} title={code.toUpperCase()}>{coachLanguageFlags[code] ?? '🌐'}</span>)}</span>
      </div>
      <span className="ayana-coach-duration">{duration} min</span>
    </div>
  </div>
}

function reservationTerms(
  session: Pick<ClassSession, 'minimumParticipants'>,
  policy: Schedule['location']['cancellationPolicy'],
  t: TFunction<'bookingPortal'>,
) {
  const terms: string[] = []
  const creditPenalty = policy.lateCancelPenaltyCredits
  const latePenalty = [
    creditPenalty > 0 ? t('credit-unit', { count: creditPenalty }) : '',
    policy.lateCancelPenaltyAmount != null && policy.lateCancelPenaltyAmount > 0 ? `${policy.lateCancelPenaltyAmount.toFixed(2)} €` : '',
  ].filter(Boolean).join(t('and'))

  terms.push(latePenalty
    ? t('cancellation-window-with-penalty', { hours: policy.lateCancelWindowHours, penalty: latePenalty })
    : t('free-cancellation-window', { hours: policy.lateCancelWindowHours }))
  if (session.minimumParticipants != null && session.minimumParticipants > 0) {
    terms.push(t('minimum-participants', { count: session.minimumParticipants }))
  }
  return terms
}
function BookingPortalRoute() {
  const { customerSlug = '', locationSlug = '' } = useParams()
  const [searchParams] = useSearchParams()
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [member, setMember] = useState<MemberState | null>(null)
  const [firstNameDraft, setFirstNameDraft] = useState('')
  const [lastNameDraft, setLastNameDraft] = useState('')
  const [memberPhoneDraft, setMemberPhoneDraft] = useState('')
  const [guestFirstName, setGuestFirstName] = useState(() => readGuestDraft(customerSlug, locationSlug).firstName)
  const [guestLastName, setGuestLastName] = useState(() => readGuestDraft(customerSlug, locationSlug).lastName)
  const [guestPhone, setGuestPhone] = useState(() => readGuestDraft(customerSlug, locationSlug).phone)
  const [guestEmail, setGuestEmail] = useState(() => readGuestDraft(customerSlug, locationSlug).email)
  const { t, i18n } = useTranslation('bookingPortal')
  const language: 'fr' | 'en' = (i18n.resolvedLanguage ?? i18n.language ?? 'fr').startsWith('fr') ? 'fr' : 'en'
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<ClassSession | null>(null)
  const [selectedAction, setSelectedAction] = useState<'book' | 'cancel'>('book')
  const [bookingConfirmation, setBookingConfirmation] = useState<{ session: ClassSession; email: string; terms: string[] } | null>(null)
  const [bookingError, setBookingError] = useState('')
  const [egymError, setEgymError] = useState('')
  const [egymCode, setEgymCode] = useState('')
  const [egymEmail, setEgymEmail] = useState('')
  const [egymPanelOpen, setEgymPanelOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [sessionFilter, setSessionFilter] = useState<'all' | 'booked'>(() => searchParams.get('filter') === 'booked' ? 'booked' : 'all')
  const [classFilter, setClassFilter] = useState(() => searchParams.get('class') ?? 'all')
  const [timeFilter, setTimeFilter] = useState<'all' | 'morning' | 'midday' | 'evening'>(() => {
    const value = searchParams.get('time')
    return value === 'morning' || value === 'midday' || value === 'evening' ? value : 'all'
  })
  const [selectedDate, setSelectedDate] = useState(() => searchParams.get('date') ?? '')
  const [sessionLayout] = useState<'list' | 'grid'>(() => searchParams.get('layout') === 'grid' ? 'grid' : 'list')
  const [activeSection, setActiveSection] = useState<'planning' | 'offers'>(() => searchParams.get('section') === 'offers' ? 'offers' : 'planning')
  const [cancellationQuote, setCancellationQuote] = useState<CancellationQuote | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [offers, setOffers] = useState<PricingOffer[]>([])
  const groupedOffers = useMemo(() => {
    const groups = new Map<string, { id: string; name?: string; offers: PricingOffer[] }>()
    for (const offer of offers) {
      const id = offer.category?.id ?? '__uncategorized__'
      const group = groups.get(id) ?? { id, name: offer.category?.name ?? undefined, offers: [] }
      group.offers.push(offer)
      groups.set(id, group)
    }
    return [...groups.values()]
  }, [offers])
  const [offersReloadKey, setOffersReloadKey] = useState(0)
  const [offersLoading, setOffersLoading] = useState(false)
  const [offersError, setOffersError] = useState('')
  const [offerCheckoutError, setOfferCheckoutError] = useState('')
  const [offerFieldErrors, setOfferFieldErrors] = useState<Partial<Record<'firstName' | 'lastName' | 'phone' | 'email', string>>>({})
  const [offerEmailBelongsToAnotherAccount, setOfferEmailBelongsToAnotherAccount] = useState(false)
  const [offerToPurchase, setOfferToPurchase] = useState<PricingOffer | null>(null)
  const [forcedOfferFlow, setForcedOfferFlow] = useState(false)
  const [purchasingOfferId, setPurchasingOfferId] = useState('')
  const [terminalOfferOrder, setTerminalOfferOrder] = useState<TerminalOfferOrder | null>(null)
  const [terminalOfferPaid, setTerminalOfferPaid] = useState(false)
  const [cancellingTerminalOffer, setCancellingTerminalOffer] = useState(false)
  const offerPurchaseInFlight = useRef(false)
  const [bookingUpsell, setBookingUpsell] = useState<{ className: string; products: ClassProductOffer[] } | null>(null)
  const [accessLoading, setAccessLoading] = useState<PublicAccessChannel | null>(null)
  const [accessError, setAccessError] = useState('')
  const [accessModal, setAccessModal] = useState<AccessModalState | null>(null)
  const [accessEmail, setAccessEmail] = useState('')
  const [accessProfileRequired, setAccessProfileRequired] = useState(false)
  const [accessFirstName, setAccessFirstName] = useState('')
  const [accessLastName, setAccessLastName] = useState('')
  const [accessPhone, setAccessPhone] = useState('')
  const [accessFieldErrors, setAccessFieldErrors] = useState<Partial<Record<'firstName' | 'lastName' | 'phone', string>>>({})
  const [accessCode, setAccessCode] = useState('')
  const [accessPasswordMode, setAccessPasswordMode] = useState(false)
  const [accessPassword, setAccessPassword] = useState('')
  const [emailAccessLoading, setEmailAccessLoading] = useState(false)
  const [emailVerificationOpen, setEmailVerificationOpen] = useState(false)
  const [emailVerificationEmail, setEmailVerificationEmail] = useState('')
  const [emailVerificationCode, setEmailVerificationCode] = useState('')
  const [emailVerificationId, setEmailVerificationId] = useState('')
  const [emailVerificationSent, setEmailVerificationSent] = useState(false)
  const [emailVerificationError, setEmailVerificationError] = useState('')
  const [emailVerificationLoading, setEmailVerificationLoading] = useState(false)
  const restoredSession = useRef(false)
  const restoredOffer = useRef(false)
  const restoredManageBooking = useRef(false)
  const handledPaymentReturn = useRef('')
  const checkoutFirstName = member ? member.identity.firstName?.trim() || firstNameDraft.trim() : guestFirstName.trim()
  const checkoutLastName = member ? member.identity.lastName?.trim() || lastNameDraft.trim() : guestLastName.trim()
  const checkoutPhone = member ? member.identity.phone?.trim() || memberPhoneDraft.trim() : guestPhone.trim()

  const openMemberEmailVerification = (email = member?.identity.email ?? '') => {
    setEmailVerificationEmail(email)
    setEmailVerificationCode('')
    setEmailVerificationId('')
    setEmailVerificationSent(false)
    setEmailVerificationError('')
    setEmailVerificationOpen(true)
  }

  const requestMemberEmailVerification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!member) return
    setEmailVerificationLoading(true)
    setEmailVerificationError('')
    try {
      const response = await apiFetch(`${API_URL}/auth/me/email-verification`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${member.token}` },
        body: JSON.stringify({ email: emailVerificationEmail.trim(), language }),
      })
      const payload = await response.json().catch(() => ({})) as { verificationId?: string; message?: string | string[] }
      if (!response.ok || !payload.verificationId) throw new Error(responseMessage(payload, t('Could not send the verification code.')))
      setEmailVerificationId(payload.verificationId)
      setEmailVerificationCode('')
      setEmailVerificationSent(true)
    } catch (reason) {
      setEmailVerificationError(reason instanceof Error ? reason.message : t('Could not send the verification code.'))
    } finally {
      setEmailVerificationLoading(false)
    }
  }

  const verifyMemberEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!member || !emailVerificationId) return
    setEmailVerificationLoading(true)
    setEmailVerificationError('')
    try {
      const response = await apiFetch(`${API_URL}/auth/me/verify-email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${member.token}` },
        body: JSON.stringify({ verificationId: emailVerificationId, code: emailVerificationCode.trim() }),
      })
      const payload = await response.json().catch(() => ({})) as { success?: boolean; message?: string | string[] }
      if (!response.ok || !payload.success) throw new Error(responseMessage(payload, t('Email verification failed.')))
      const updatedMember = { ...member, identity: { ...member.identity, email: emailVerificationEmail.trim(), emailVerified: true } }
      setMember(updatedMember)
      localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(updatedMember))
      setEmailVerificationOpen(false)
      setNotice(t('Email confirmed. You can now confirm your booking.'))
    } catch (reason) {
      setEmailVerificationError(reason instanceof Error ? reason.message : t('Email verification failed.'))
    } finally {
      setEmailVerificationLoading(false)
    }
  }

  useEffect(() => {
    const draft = readGuestDraft(customerSlug, locationSlug)
    setGuestFirstName(draft.firstName)
    setGuestLastName(draft.lastName)
    setGuestPhone(draft.phone)
    setGuestEmail(draft.email)
  }, [customerSlug, locationSlug])

  const updateGuestDraft = (field: keyof BookingGuestDraft, value: string) => {
    const draft = { firstName: guestFirstName, lastName: guestLastName, phone: guestPhone, email: guestEmail, [field]: value }
    setGuestFirstName(draft.firstName)
    setGuestLastName(draft.lastName)
    setGuestPhone(draft.phone)
    setGuestEmail(draft.email)
    saveGuestDraft(customerSlug, locationSlug, draft)
  }

  const changeLanguage = (nextLanguage: 'fr' | 'en') => {
    void i18n.changeLanguage(nextLanguage)
    try { localStorage.setItem('ayana-booking-language', nextLanguage) } catch { /* language still changes for this visit */ }
  }

  const logout = () => {
    try { localStorage.removeItem(sessionKey(customerSlug, locationSlug)) } catch { /* clear in-memory session even if storage is unavailable */ }
    setMember(null)
    setFirstNameDraft('')
    setLastNameDraft('')
    setMemberPhoneDraft('')
    setSessionFilter('all')
    setNotice('')
  }

  useEffect(() => {
    const url = new URL(window.location.href)
    const params = url.searchParams
    const syncParam = (key: string, value: string, defaultValue?: string) => {
      if (!value || value === defaultValue) params.delete(key)
      else params.set(key, value)
    }

    syncParam('section', activeSection, 'planning')
    syncParam('filter', sessionFilter, 'all')
    syncParam('class', classFilter, 'all')
    syncParam('time', timeFilter, 'all')
    syncParam('date', selectedDate)
    syncParam('layout', sessionLayout, 'list')

    const nextUrl = `${url.pathname}${url.search}${url.hash}`
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (nextUrl !== currentUrl) window.history.replaceState(window.history.state, '', nextUrl)
  }, [activeSection, sessionFilter, classFilter, timeFilter, selectedDate, sessionLayout])

  useEffect(() => {
    let active = true
    const tokenFromUrl = searchParams.get('token')
    const sessionTokenFromUrl = searchParams.get('session_token')
    const emailAccessParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const emailAccessId = emailAccessParams.get('emailAccessId')
    const emailAccessCode = emailAccessParams.get('emailAccessCode')
    if (emailAccessId || emailAccessCode) {
      const url = new URL(window.location.href)
      url.hash = ''
      window.history.replaceState({}, '', `${url.pathname}${url.search}`)
    }
    if (tokenFromUrl) {
      const url = new URL(window.location.href)
      url.searchParams.delete('token')
      url.searchParams.delete('session_token')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    } else if (sessionTokenFromUrl) {
      const url = new URL(window.location.href)
      url.searchParams.delete('session_token')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    }

    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const scheduleResponse = await apiFetch(`${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}`, { cache: 'no-store' })
        const schedulePayload = await scheduleResponse.json().catch(() => ({})) as Schedule & { message?: string | string[] }
        if (!scheduleResponse.ok) throw new Error(responseMessage(schedulePayload, t("This schedule could not be found.")))
        if (!active) return
        setSchedule(schedulePayload)
        setSelectedDate((current) => current && schedulePayload.sessions.some((session) => session.localDate === current)
          ? current
          : schedulePayload.sessions[0]?.localDate ?? '')

        if (emailAccessId || emailAccessCode) {
          if (!emailAccessId || !emailAccessCode) {
            if (active) setNotice(t("This sign-in link is incomplete. Request a new one."))
            return
          }
          const accessResponse = await apiFetch(`${API_URL}/public-access/email/verify`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ verificationId: emailAccessId, code: emailAccessCode }),
          })
          const accessPayload = await accessResponse.json().catch(() => ({})) as { url?: string; message?: string | string[] }
          if (!accessResponse.ok || !accessPayload.url) {
            if (active) setNotice(responseMessage(accessPayload, t("This link has expired. Request a new one.")))
            return
          }
          window.location.replace(accessPayload.url)
          return
        }

        const saved = tokenFromUrl ? null : readSession(customerSlug, locationSlug)
        const handoffToken = tokenFromUrl
        const sessionToken = sessionTokenFromUrl ?? saved?.token
        if (!handoffToken && !sessionToken) {
          if (active) setMember(null)
          return
        }
        const endpoint = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/${handoffToken ? 'session' : 'me'}`
        const response = await apiFetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(sessionToken ? { authorization: `Bearer ${sessionToken}` } : {}) },
          body: JSON.stringify(handoffToken ? { token: handoffToken } : {}),
        })
        const statePayload = await response.json().catch(() => ({})) as Partial<MemberState> & { message?: string | string[] }
        if (!response.ok || !statePayload.identity || typeof statePayload.creditBalance !== 'number') {
          if (sessionToken) localStorage.removeItem(sessionKey(customerSlug, locationSlug))
          if (active) setNotice(responseMessage(statePayload, t("This link has expired. Open the latest link from your messages.")))
          return
        }
        const token = handoffToken ? statePayload.token : sessionToken
        if (!token) return
        const nextMember = {
          ...statePayload,
          token,
          hasUnlimitedContract: statePayload.hasUnlimitedContract === true,
          bookedSessionIds: statePayload.bookedSessionIds ?? [],
          bookings: statePayload.bookings ?? [],
        } as MemberState
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextMember))
        if (active) {
          setMember(nextMember)
          setFirstNameDraft(nextMember.identity.firstName ?? '')
          setLastNameDraft(nextMember.identity.lastName ?? '')
          setMemberPhoneDraft(nextMember.identity.phone ?? '')
          setNotice('')
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : (t("Could not load the schedule.")))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [customerSlug, locationSlug, searchParams])

  const booked = useMemo(() => new Set(member?.bookedSessionIds ?? []), [member?.bookedSessionIds])
  const memberSessions = useMemo(() => {
    const sessions = schedule?.sessions ?? []
    if (sessionFilter !== 'booked') return sessions
    return member ? sessions.filter((session) => booked.has(session.id)) : []
  }, [schedule, member, sessionFilter, booked])
  const sessionDates = useMemo(() => scheduleDates(schedule?.location.timezone), [schedule?.location.timezone])
  const classNames = useMemo(() => [...new Set(memberSessions.map((session) => session.name))].sort((a, b) => a.localeCompare(b)), [memberSessions])
  const visibleSessions = useMemo(() => memberSessions.filter((session) => {
    if (classFilter !== 'all' && session.name !== classFilter) return false
    const hour = Number(session.localStartTime.slice(0, 2))
    if (timeFilter === 'morning' && (hour < 6 || hour >= 12)) return false
    if (timeFilter === 'midday' && (hour < 12 || hour >= 17)) return false
    if (timeFilter === 'evening' && (hour < 17 || hour >= 24)) return false
    return true
  }), [memberSessions, classFilter, timeFilter])
  const sessionsByDate = useMemo(() => {
    const sessions = visibleSessions
    return sessions.reduce<Record<string, ClassSession[]>>((groups, session) => {
      ;(groups[session.localDate] ??= []).push(session)
      return groups
    }, {})
  }, [visibleSessions])
  const selectedDateSessions = sessionsByDate[selectedDate] ?? []
  const displayedSessions = sessionFilter === 'booked' ? visibleSessions : selectedDateSessions
  const selectDate = (date: string) => {
    setSelectedDate(date)
  }
  const selectedClassBalance = selected && member ? member.classCreditBalances?.[selected.classTypeId] : undefined
  const needsCredits = Boolean(selected && member && selectedAction === 'book' && !selectedClassBalance?.unlimited && (forcedOfferFlow || (selectedClassBalance?.credits ?? 0) < selected.creditCost))
  const openAccessLink = async (channel: PublicAccessChannel, state: Record<string, unknown>) => {
    setAccessLoading(channel)
    setAccessError('')
    try {
      const url = await createPublicAccessLink({
        apiUrl: API_URL,
        customerSlug,
        locationSlug,
        destination: 'BOOKING',
        channel,
        language,
        state,
      })
      window.location.assign(url)
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : (t("Could not prepare the link.")))
      setAccessLoading(null)
    }
  }
  const openAccessModal = (state: Record<string, unknown>, email = '') => {
    setAccessError('')
    setAccessEmail(email)
    setAccessProfileRequired(false)
    setAccessFirstName('')
    setAccessLastName('')
    setAccessPhone('')
    setAccessFieldErrors({})
    setAccessCode('')
    setAccessPasswordMode(false)
    setAccessPassword('')
    setAccessModal({ view: 'choose', state, email: '' })
  }
  const loginWithPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!accessModal) return
    setEmailAccessLoading(true)
    setAccessError('')
    try {
      const response = await apiFetch(`${API_URL}/public-access/email/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customerSlug, locationSlug, destination: 'BOOKING', email: accessEmail.trim(), password: accessPassword, language, state: accessModal.state }),
      })
      const payload = await response.json().catch(() => ({})) as { url?: string; message?: string | string[] }
      if (response.status === 401) throw new Error(t("Invalid email or password."))
      if (!response.ok || !payload.url) throw new Error(responseMessage(payload, t("Invalid email or password.")))
      window.location.assign(payload.url)
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : t("Invalid email or password."))
    } finally {
      setEmailAccessLoading(false)
    }
  }
  const requestEmailAccessCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (!accessModal) return
    if (accessProfileRequired) {
      const errors: Partial<Record<'firstName' | 'lastName' | 'phone', string>> = {}
      if (!accessFirstName.trim()) errors.firstName = t("This field is required.")
      if (!accessLastName.trim()) errors.lastName = t("This field is required.")
      if (!accessPhone.trim()) errors.phone = t("This field is required.")
      else if (validatePhone(accessPhone)) errors.phone = t("Enter a valid phone number.")
      if (Object.keys(errors).length) {
        setAccessFieldErrors(errors)
        return
      }
    }
    setEmailAccessLoading(true)
    setAccessError('')
    try {
      const response = await apiFetch(`${API_URL}/public-access/email/request`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customerSlug,
          locationSlug,
          destination: 'BOOKING',
          email: accessEmail.trim(),
          ...(accessProfileRequired ? { firstName: accessFirstName.trim(), lastName: accessLastName.trim(), phone: accessPhone.trim() } : {}),
          language,
          state: accessModal.state,
        }),
      })
      const payload = await response.json().catch(() => ({})) as { verificationId?: string; requiresProfile?: boolean; field?: string; message?: string | string[] }
      if (!response.ok) {
        if (payload.field === 'phone') {
          setAccessFieldErrors({ phone: responseMessage(payload, t("This phone number is already associated with another account.")) })
          setAccessError('')
          return
        }
        throw new Error(responseMessage(payload, t("Could not send the code.")))
      }
      if (payload.requiresProfile) {
        setAccessProfileRequired(true)
        setAccessError('')
        return
      }
      if (!payload.verificationId) throw new Error(responseMessage(payload, t("Could not send the code.")))
      setAccessCode('')
      setAccessModal({ ...accessModal, view: 'code', email: accessEmail.trim(), verificationId: payload.verificationId })
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : (t("Could not send the code.")))
    } finally {
      setEmailAccessLoading(false)
    }
  }
  const verifyEmailAccessCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!accessModal?.verificationId) return
    setEmailAccessLoading(true)
    setAccessError('')
    try {
      const response = await apiFetch(`${API_URL}/public-access/email/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ verificationId: accessModal.verificationId, code: accessCode.trim() }),
      })
      const payload = await response.json().catch(() => ({})) as { url?: string; message?: string | string[] }
      if (!response.ok || !payload.url) throw new Error(responseMessage(payload, t("The code is incorrect or expired.")))
      window.location.assign(payload.url)
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : (t("The code is incorrect or expired.")))
    } finally {
      setEmailAccessLoading(false)
    }
  }
  const accessState = (resume: 'page' | 'session' | 'offer' = 'page') => ({
    section: activeSection,
    date: selectedDate,
    filter: sessionFilter,
    className: classFilter,
    time: timeFilter,
    layout: sessionLayout,
    ...(searchParams.get('manageBooking') ? { manageBooking: searchParams.get('manageBooking') } : {}),
    ...(resume === 'session' && selected ? { resumeSession: selected.id } : {}),
    ...(resume === 'offer' && offerToPurchase ? { resumeOffer: offerToPurchase.id } : {}),
  })
  const renderAccessButtons = (state: Record<string, unknown>, buttonClass: string) => <div className="booking-access-buttons">
    <button type="button" className={buttonClass} onClick={() => openAccessModal(state)}>{t("Sign in")}<span>→</span></button>
  </div>

  useEffect(() => {
    if (!schedule || restoredSession.current) return
    const sessionId = searchParams.get('resumeSession')
    if (!sessionId) return
    const session = schedule.sessions.find((item) => item.id === sessionId)
    if (!session) return
    restoredSession.current = true
    setActiveSection(searchParams.get('resumeOffer') ? 'offers' : 'planning')
    setSelected(session)
    setSelectedAction('book')
    const url = new URL(window.location.href)
    url.searchParams.delete('resumeSession')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [schedule, searchParams])

  useEffect(() => {
    if (!member || !offers.length || restoredOffer.current) return
    const offerId = searchParams.get('resumeOffer')
    if (!offerId) return
    const offer = offers.find((item) => item.id === offerId)
    if (!offer) return
    restoredOffer.current = true
    setActiveSection('offers')
    setOfferToPurchase(offer)
    const url = new URL(window.location.href)
    url.searchParams.delete('resumeOffer')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [offers, member, searchParams])

  useEffect(() => {
    const shouldLoadOffers = activeSection === 'offers' || Boolean(selected && selectedAction === 'book')
    if (!shouldLoadOffers) {
      setOffers([])
      setOffersError('')
      return
    }
    let active = true
    setOffersLoading(true)
    setOffersError('')
    const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/offers`
    setOffers([])
    void apiFetch(url, { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json', ...(member?.token ? { authorization: `Bearer ${member.token}` } : {}) }, body: JSON.stringify(activeSection === 'offers' ? {} : selected ? { sessionId: selected.id } : {}) })
      .then(async (response) => {
        const payload = await response.json().catch(() => []) as PricingOffer[] & { message?: string | string[] }
        if (!response.ok) throw new Error(responseMessage(payload, t("Could not load available plans.")))
        if (active) setOffers(Array.isArray(payload) ? payload : [])
      })
      .catch((reason) => { if (active) setOffersError(reason instanceof Error ? reason.message : (t("Could not load available plans."))) })
      .finally(() => { if (active) setOffersLoading(false) })
    return () => { active = false }
  }, [customerSlug, locationSlug, member?.token, needsCredits, selected?.id, selectedAction, activeSection, language, offersReloadKey])

  useEffect(() => {
    if (!member) return
    const refreshOnReturn = async () => {
      const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/me`
      try {
        const response = await apiFetch(url, { method: 'POST', headers: { authorization: `Bearer ${member.token}` } })
        const payload = await response.json().catch(() => ({})) as Partial<MemberState>
        if (!response.ok || typeof payload.creditBalance !== 'number') return
        const updated = { ...member, ...payload, token: member.token } as MemberState
        setMember(updated)
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(updated))
      } catch { /* keep the current schedule if refresh is temporarily unavailable */ }
    }
    window.addEventListener('focus', refreshOnReturn)
    return () => window.removeEventListener('focus', refreshOnReturn)
  }, [customerSlug, locationSlug, member?.token])

  useEffect(() => {
    if (searchParams.get('payment') !== 'cancelled') return
    setNotice(t("Payment cancelled. You can continue whenever you’re ready."))
    const cleanUrl = new URL(window.location.href)
    cleanUrl.searchParams.delete('payment')
    window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`)
  }, [searchParams, language])

  useEffect(() => {
    const payment = searchParams.get('payment')
    const sessionId = searchParams.get('sessionId')
    if (payment !== 'success' || !schedule || !member) return
    const returnKey = `${payment}:${sessionId ?? 'offers'}`
    if (handledPaymentReturn.current === returnKey) return
    const session = sessionId ? schedule.sessions.find((item) => item.id === sessionId) : null
    if (sessionId && !session) return

    handledPaymentReturn.current = returnKey
    setActiveSection(session ? 'planning' : 'offers')
    if (session) {
      const filter = searchParams.get('filter')
      setSessionFilter(filter === 'booked' ? 'booked' : 'all')
      setSelected(session)
      setSelectedAction('book')
      setForcedOfferFlow(false)
      setBookingError('')
      setOffersError('')
    }
    setNotice((session ? t("Payment complete. Refreshing your credits so you can continue this booking…") : t("Payment complete. Refreshing your credits…")))

    const cleanUrl = new URL(window.location.href)
    cleanUrl.searchParams.delete('payment')
    cleanUrl.searchParams.delete('sessionId')
    cleanUrl.searchParams.delete('filter')
    cleanUrl.searchParams.delete('section')
    window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`)

    let active = true
    const refreshCredits = async () => {
      const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/me`
      for (let attempt = 0; attempt < 8 && active; attempt += 1) {
        try {
          const response = await apiFetch(url, { method: 'POST', headers: { authorization: `Bearer ${member.token}` } })
          const payload = await response.json().catch(() => ({})) as Partial<MemberState>
          if (response.ok && typeof payload.creditBalance === 'number') {
            const updated = { ...member, ...payload, token: member.token } as MemberState
            setMember(updated)
            localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(updated))
            const usable = session ? updated.classCreditBalances?.[session.classTypeId] : undefined
            if (!session || usable?.unlimited || (usable?.credits ?? 0) >= session.creditCost) {
              setNotice((session ? t("Your credits are up to date. You can now confirm this booking.") : t("Your credits are up to date. You can view your plans and book a class.")))
              return
            }
          }
        } catch { /* Stripe webhook or network may still be settling; retry below. */ }
        await new Promise((resolve) => window.setTimeout(resolve, 1200))
      }
      if (active) setNotice((session ? t("Payment complete. Your balance is taking a little longer to update; this class is still selected, please try again shortly.") : t("Payment complete. Your balance is taking a little longer to update; please try again shortly.")))
    }
    void refreshCredits()
    return () => { active = false }
  }, [customerSlug, locationSlug, member?.token, schedule, searchParams, language])

  const openBooking = (session: ClassSession) => {
    setOffersReloadKey((value) => value + 1)
    setBookingError('')
    setEgymCode('')
    setEgymEmail(member?.identity.email ?? guestEmail)
    setEgymPanelOpen(false)
    setBookingUpsell(null)
    setForcedOfferFlow(false)
    setSelectedAction('book')
    setCancellationQuote(null)
    setSelected(session)
    if (!member) openAccessModal({
      section: 'planning',
      date: session.localDate,
      filter: sessionFilter,
      className: classFilter,
      time: timeFilter,
      layout: sessionLayout,
      resumeSession: session.id,
    })
  }

  const openWellpassBooking = (session: ClassSession) => {
    openBooking(session)
    setAccessModal(null)
    setEgymPanelOpen(true)
  }

  const openCancellation = async (session: ClassSession, bookingId: string) => {
    if (!member) return
    setEgymPanelOpen(false)
    setBookingUpsell(null)
    setSelected(session)
    setSelectedAction('cancel')
    setBookingError('')
    setCancellationQuote(null)
    setQuoteLoading(true)
    const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/bookings/${encodeURIComponent(bookingId)}/cancellation-quote`
    try {
      const response = await apiFetch(url, { method: 'POST', headers: { authorization: `Bearer ${member.token}` } })
      const payload = await response.json().catch(() => ({})) as CancellationQuote & { message?: string | string[] }
      if (!response.ok) throw new Error(responseMessage(payload, t("Cancellation policy could not be loaded.")))
      setCancellationQuote(payload)
    } catch (reason) {
      setBookingError(reason instanceof Error ? reason.message : (t("Cancellation policy could not be loaded.")))
    } finally { setQuoteLoading(false) }
  }

  useEffect(() => {
    if (!schedule || !member || restoredManageBooking.current) return
    const bookingId = searchParams.get('manageBooking')
    if (!bookingId) return
    const booking = member.bookings.find((item) => item.bookingId === bookingId)
    const session = booking ? schedule.sessions.find((item) => item.id === booking.sessionId) : null
    if (!booking || !session) return
    restoredManageBooking.current = true
    setActiveSection('planning')
    setSessionFilter('booked')
    setSelectedDate(session.localDate)
    void openCancellation(session, booking.bookingId)
    const url = new URL(window.location.href)
    url.searchParams.delete('manageBooking')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [schedule, member, searchParams])

  const purchaseOffer = async (pricingOptionId: string, paymentMethod: 'link' | 'terminal' = 'link') => {
    if (!member) {
      openAccessModal({ ...accessState(selected ? 'session' : 'page'), section: 'offers', resumeOffer: pricingOptionId }, guestEmail.trim())
      return
    }
    if (offerPurchaseInFlight.current) return
    const firstName = checkoutFirstName
    const lastName = checkoutLastName
    const phone = checkoutPhone
    const errors: Partial<Record<'firstName' | 'lastName' | 'phone' | 'email', string>> = {}
    if (!firstName) errors.firstName = t("This field is required.")
    if (!lastName) errors.lastName = t("This field is required.")
    if (!phone) errors.phone = t("This field is required.")
    else if (validatePhone(phone)) errors.phone = t("Enter a valid phone number.")
    if (!member && !guestEmail.trim()) errors.email = t("This field is required.")
    else if (!member && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) errors.email = t("Enter a valid email address.")
    if (Object.keys(errors).length) {
      setOfferFieldErrors(errors)
      setOfferCheckoutError('')
      return
    }
    setOfferFieldErrors({})
    offerPurchaseInFlight.current = true
    setPurchasingOfferId(pricingOptionId)
    setOfferCheckoutError('')
    setOfferEmailBelongsToAnotherAccount(false)
    try {
      const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/offers/checkout`
      const response = await apiFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(member?.token ? { authorization: `Bearer ${member.token}` } : {}) },
        body: JSON.stringify({
          pricingOptionId,
          ...(selected?.id ? { sessionId: selected.id, sessionFilter } : {}),
          paymentMethod,
          language,
          firstName,
          lastName,
          phone,
          ...(!member ? { email: guestEmail.trim() } : {}),
        }),
      })
      const payload = await response.json().catch(() => ({})) as { checkoutUrl?: string; awaitingPayment?: boolean; orderId?: string; cancellationToken?: string; shortCode?: string; message?: string | string[] }
      if (!response.ok) throw new Error(responseMessage(payload, t("Could not prepare checkout.")))
      if (payload.awaitingPayment) {
        if (!payload.orderId || !payload.cancellationToken) throw new Error(responseMessage(payload, t("Could not prepare checkout.")))
        setTerminalOfferPaid(false)
        setTerminalOfferOrder({ orderId: payload.orderId, cancellationToken: payload.cancellationToken, shortCode: payload.shortCode })
        setOfferToPurchase(null)
        return
      }
      if (!payload.checkoutUrl) throw new Error(responseMessage(payload, t("Could not prepare online checkout.")))
      if (member && (!member.identity.firstName?.trim() || !member.identity.lastName?.trim() || !member.identity.phone?.trim())) {
        const updated = { ...member, identity: {
          ...member.identity,
          firstName: member.identity.firstName?.trim() || firstName,
          lastName: member.identity.lastName?.trim() || lastName,
          phone: member.identity.phone?.trim() || phone,
        } }
        setMember(updated)
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(updated))
      }
      window.location.assign(payload.checkoutUrl)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : t("Could not prepare checkout.")
      setOfferCheckoutError(message)
      const normalized = message.toLocaleLowerCase()
      setOfferEmailBelongsToAnotherAccount(normalized.includes('already associated with another ayana account')
        || normalized.includes('déjà associée à un autre compte ayana')
        || normalized.includes('déjà associé à un autre compte ayana'))
    } finally {
      offerPurchaseInFlight.current = false
      setPurchasingOfferId('')
    }
  }

  useEffect(() => {
    if (!terminalOfferOrder || !member?.token || terminalOfferPaid) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const checkPayment = async () => {
      try {
        const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/offers/${encodeURIComponent(terminalOfferOrder.orderId)}/purchase-status`
        const response = await apiFetch(url, { headers: { authorization: `Bearer ${member.token}` }, cache: 'no-store' })
        if (!response.ok) throw new Error('Could not check payment status.')
        const result = await response.json() as { paymentStatus?: string }
        if (!active) return
        if (result.paymentStatus === 'PAID') {
          setTerminalOfferPaid(true)
          setOfferCheckoutError('')
          setOffersReloadKey((value) => value + 1)
          const memberResponse = await apiFetch(`${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/me`, {
            method: 'POST', headers: { authorization: `Bearer ${member.token}` }, cache: 'no-store',
          })
          const updated = await memberResponse.json().catch(() => ({})) as Partial<MemberState>
          if (active && memberResponse.ok && typeof updated.creditBalance === 'number') {
            const next = { ...member, ...updated, token: member.token } as MemberState
            setMember(next)
            localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(next))
          }
          return
        }
        if (result.paymentStatus === 'CANCELLED') {
          setTerminalOfferOrder(null)
          setNotice(t("Payment cancelled. You can continue whenever you’re ready."))
          return
        }
      } catch {
        // Keep checking while the payment screen is open.
      }
      if (active) timer = setTimeout(() => void checkPayment(), 2_000)
    }
    void checkPayment()
    return () => { active = false; if (timer) clearTimeout(timer) }
  }, [customerSlug, locationSlug, member?.token, terminalOfferOrder?.orderId, terminalOfferPaid])

  const cancelTerminalOffer = async () => {
    if (!terminalOfferOrder || cancellingTerminalOffer) return
    setCancellingTerminalOffer(true)
    setOfferCheckoutError('')
    try {
      const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/offers/${encodeURIComponent(terminalOfferOrder.orderId)}/cancel-terminal`
      const response = await apiFetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cancellationToken: terminalOfferOrder.cancellationToken }),
      })
      const payload = await response.json().catch(() => ({})) as { message?: string | string[] }
      if (!response.ok) throw new Error(responseMessage(payload, t("Could not cancel this purchase.")))
      setTerminalOfferOrder(null)
      setTerminalOfferPaid(false)
      setOfferCheckoutError('')
    } catch (reason) {
      setOfferCheckoutError(reason instanceof Error ? reason.message : t("Could not cancel this purchase."))
    } finally { setCancellingTerminalOffer(false) }
  }

  const createBooking = async () => {
    if (!selected || !member) return
    if (!member.identity.email?.trim() || member.identity.emailVerified !== true) {
      openMemberEmailVerification()
      return
    }
    if (!member.identity.firstName?.trim() && !firstNameDraft.trim()) {
      setBookingError(t("Enter your first name before booking this class."))
      return
    }
    setSubmitting(true)
    setBookingError('')
    try {
      const response = await apiFetch(`${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/bookings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${member.token}` },
        body: JSON.stringify({ sessionId: selected.id, ...(!member.identity.firstName?.trim() ? { firstName: firstNameDraft.trim() } : {}) }),
      })
      const payload = await response.json().catch(() => ({})) as BookingResult & { message?: string | string[]; code?: string }
      if (!response.ok) {
        if (payload.code === 'EMAIL_REQUIRED' || payload.code === 'EMAIL_VERIFICATION_REQUIRED') {
          openMemberEmailVerification()
          return
        }
        throw new Error(responseMessage(payload, t("The booking could not be confirmed.")))
      }
      const nextMember = {
        ...member,
        identity: { ...member.identity, firstName: member.identity.firstName?.trim() || firstNameDraft.trim() },
        creditBalance: payload.creditBalance,
        bookedSessionIds: [...new Set([...member.bookedSessionIds, selected.id])],
        bookings: [...member.bookings.filter((booking) => booking.sessionId !== selected.id), { bookingId: payload.bookingId, sessionId: selected.id, status: payload.status }],
      }
      localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextMember))
      setMember(nextMember)
      void apiFetch(`${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/me`, {
        method: 'POST', headers: { authorization: `Bearer ${member.token}` },
      }).then(async (response) => response.ok ? response.json() : null).then((latest: Partial<MemberState> | null) => {
        if (!latest?.identity) return
        const refreshed = { ...nextMember, ...latest, token: member.token } as MemberState
        setMember(refreshed)
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(refreshed))
      }).catch(() => undefined)
      setSchedule((current) => current ? {
        ...current,
        sessions: current.sessions.map((session) => session.id === selected.id ? {
          ...session,
          bookedCount: Math.min(session.capacity, session.bookedCount + 1),
          availableSpots: Math.max(0, session.availableSpots - 1),
          isWaitlist: session.bookedCount + 1 >= session.capacity,
        } : session),
      } : current)
      const products = payload.status === 'CONFIRMED' ? payload.relatedProducts ?? [] : []
      const hasBookingUpsell = products.length > 0
      const terms = payload.status === 'CONFIRMED' && schedule
        ? reservationTerms(selected, schedule.location.cancellationPolicy, t)
        : []
      const confirmationMessage = payload.status === 'WAITLISTED'
        ? (t("You are on the waitlist. A confirmation was sent to your linked channels."))
        : (t("Booking confirmed. A confirmation was sent to your linked channels."))
      setNotice(hasBookingUpsell
        ? ''
        : [confirmationMessage, ...terms.map((term) => `• ${term}`)].join('\n'))
      setBookingUpsell(hasBookingUpsell
        ? { className: selected.name, products }
        : null)
      if (!hasBookingUpsell) setSelected(null)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : (t("Booking failed. Please try again."))
      setBookingError(message)
      if (/credit|crédit|balance/i.test(message)) setForcedOfferFlow(true)
    } finally { setSubmitting(false) }
  }

  const confirmEgymBooking = async () => {
    if (!selected || selectedAction !== 'book' || !selected.egymAvailable || selected.isWaitlist || submitting) return
    const email = member?.identity.email?.trim() || (member ? egymEmail.trim() : guestEmail.trim())
    if (!egymCode.trim()) {
      setEgymError(t("Enter your Wellpass code."))
      return
    }
    if (!email) {
      setEgymError(t("Enter the email address for your Wellpass account."))
      return
    }
    if (!member && (!guestFirstName.trim() || !guestLastName.trim())) {
      setEgymError(t("Enter your first and last name."))
      return
    }
    if (member && !member.identity.firstName?.trim() && !firstNameDraft.trim()) {
      setEgymError(t("Enter your first name before booking this class."))
      return
    }

    const payload = {
      sessionId: selected.id,
      code: egymCode.trim(),
      email,
      language,
      ...(member
        ? (!member.identity.firstName?.trim() ? { firstName: firstNameDraft.trim() } : {})
        : { firstName: guestFirstName.trim(), lastName: guestLastName.trim() }),
    }
    const endpoint = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/bookings/egym`
    setSubmitting(true)
    setEgymError('')
    try {
      let authorizationToken = member?.token
      let authenticatedByValidation = false
      const headers = () => ({ 'content-type': 'application/json', ...(authorizationToken ? { authorization: `Bearer ${authorizationToken}` } : {}) })
      const validateResponse = await apiFetch(`${endpoint}/validate`, { method: 'POST', headers: headers(), body: JSON.stringify(payload) })
      const validatePayload = await validateResponse.json().catch(() => ({})) as EgymValidationResult
      if (!validateResponse.ok) {
        if (member && (validatePayload.code === 'EMAIL_REQUIRED' || validatePayload.code === 'EMAIL_VERIFICATION_REQUIRED')) {
          openMemberEmailVerification(member.identity.email?.trim() || email)
          return
        }
        throw new Error(responseMessage(validatePayload, t("Could not verify the Wellpass code.")))
      }

      if (validatePayload.sessionToken && validatePayload.member) {
        authorizationToken = validatePayload.sessionToken
        authenticatedByValidation = true
        const nextMember = {
          ...validatePayload.member,
          token: authorizationToken,
          hasUnlimitedContract: validatePayload.member.hasUnlimitedContract === true,
          bookedSessionIds: validatePayload.member.bookedSessionIds ?? [],
          bookings: validatePayload.member.bookings ?? [],
        } as MemberState
        setMember(nextMember)
        setFirstNameDraft(nextMember.identity.firstName ?? '')
        setLastNameDraft(nextMember.identity.lastName ?? '')
        setMemberPhoneDraft(nextMember.identity.phone ?? '')
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextMember))
      }

      const response = await apiFetch(`${endpoint}/confirm`, { method: 'POST', headers: headers(), body: JSON.stringify(payload) })
      const result = await response.json().catch(() => ({})) as EgymBookingResult & { message?: string | string[] }
      if (!response.ok) {
        if (member && (result.code === 'EMAIL_REQUIRED' || result.code === 'EMAIL_VERIFICATION_REQUIRED')) {
          openMemberEmailVerification(member.identity.email?.trim() || email)
          return
        }
        throw new Error(responseMessage(result, t("The Wellpass booking could not be confirmed.")))
      }

      const sessionToken = result.sessionToken || authorizationToken || member?.token
      if (sessionToken) {
        const memberResponse = await apiFetch(`${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/me`, {
          method: 'POST',
          headers: { authorization: `Bearer ${sessionToken}` },
        })
        const memberPayload = await memberResponse.json().catch(() => ({})) as EgymMemberPayload
        if (memberResponse.ok && memberPayload.identity && typeof memberPayload.creditBalance === 'number') {
          const nextMember = {
            ...memberPayload,
            token: sessionToken,
            hasUnlimitedContract: memberPayload.hasUnlimitedContract === true,
            bookedSessionIds: memberPayload.bookedSessionIds ?? [],
            bookings: memberPayload.bookings ?? [],
          } as MemberState
          setMember(nextMember)
          setFirstNameDraft(nextMember.identity.firstName ?? '')
          setLastNameDraft(nextMember.identity.lastName ?? '')
          setMemberPhoneDraft(nextMember.identity.phone ?? '')
          localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextMember))
        }
      }

      if (!member && !authenticatedByValidation && sessionToken) {
        saveGuestDraft(customerSlug, locationSlug, { firstName: guestFirstName, lastName: guestLastName, phone: guestPhone, email })
      }
      setSchedule((current) => current ? {
        ...current,
        sessions: current.sessions.map((session) => session.id === selected.id ? {
          ...session,
          bookedCount: Math.min(session.capacity, session.bookedCount + 1),
          availableSpots: Math.max(0, session.availableSpots - 1),
          isWaitlist: session.bookedCount + 1 >= session.capacity,
        } : session),
      } : current)
      const terms = schedule ? reservationTerms(selected, schedule.location.cancellationPolicy, t) : []
      setNotice('')
      setBookingConfirmation({ session: selected, email, terms })
      setSelected(null)
      setEgymPanelOpen(false)
      setEgymCode('')
    } catch (reason) {
      setEgymError(reason instanceof Error ? reason.message : (t("The Wellpass booking could not be confirmed.")))
    } finally { setSubmitting(false) }
  }

  const cancelBooking = async () => {
    if (!selected || !member || !cancellationQuote?.canCancel) return
    const booking = member.bookings.find((item) => item.sessionId === selected.id)
    if (!booking) return
    setSubmitting(true)
    setBookingError('')
    try {
      const url = `${API_URL}/public-booking/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/bookings/${encodeURIComponent(booking.bookingId)}/cancel`
      const response = await apiFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${member.token}` },
        body: JSON.stringify({ confirmCancellation: true, confirmLateCancellation: true }),
      })
      const payload = await response.json().catch(() => ({})) as { status?: string; creditBalance?: number; message?: string | string[] }
      if (!response.ok) throw new Error(responseMessage(payload, t("Cancellation failed.")))
      const nextMember = {
        ...member,
        creditBalance: payload.creditBalance ?? member.creditBalance,
        bookedSessionIds: member.bookedSessionIds.filter((sessionId) => sessionId !== selected.id),
        bookings: member.bookings.filter((item) => item.sessionId !== selected.id),
      }
      setMember(nextMember)
      localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextMember))
      if (cancellationQuote.bookingStatus === 'CONFIRMED') {
        setSchedule((current) => current ? {
          ...current,
          sessions: current.sessions.map((session) => session.id === selected.id ? {
            ...session,
            bookedCount: Math.max(0, session.bookedCount - 1),
            availableSpots: Math.min(session.capacity, session.availableSpots + 1),
            isWaitlist: false,
          } : session),
        } : current)
      }
      setNotice(t("Booking cancelled. The credit policy has been applied."))
      setSelected(null)
      setCancellationQuote(null)
    } catch (reason) {
      setBookingError(reason instanceof Error ? reason.message : (t("Cancellation failed.")))
    } finally { setSubmitting(false) }
  }

  const formatDate = (date: string) => {
    const [year, month, day] = date.split('-').map(Number)
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: schedule?.location.timezone ?? 'Europe/Paris',
    }).format(new Date(Date.UTC(year, month - 1, day, 12)))
  }

  const formatDateParts = (date: string) => {
    const [year, month, day] = date.split('-').map(Number)
    const value = new Date(Date.UTC(year, month - 1, day, 12))
    return {
      weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: schedule?.location.timezone ?? 'Europe/Paris' }).format(value).replace('.', ''),
      day: new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', timeZone: schedule?.location.timezone ?? 'Europe/Paris' }).format(value).replace('.', ''),
    }
  }

  const renderPricingOffer = (offer: PricingOffer, standalone = false) => {
    const price = new Intl.NumberFormat(locale, { style: 'currency', currency: offer.currency || 'EUR' }).format(offer.price)
    const originalPrice = offer.originalPrice == null ? null : new Intl.NumberFormat(locale, { style: 'currency', currency: offer.currency || 'EUR' }).format(offer.originalPrice)
    const creditsLabel = offer.creditsTotal != null
      ? `${offer.creditsTotal} ${t("total credits")}`
      : offer.creditsPerPeriod != null
        ? `${offer.creditsPerPeriod} ${t("credits")} / ${t((offer.creditsRefreshInterval ?? 'MONTHLY').toLowerCase())}`
        : (t("Unlimited access"))
    const billingLabel = offer.billingInterval && offer.billingInterval !== 'ONCE'
      ? `${t("Billed")} ${offer.billingInterval.toLowerCase()}`
      : (t("One-time payment"))
    const openOffer = () => {
      setOfferCheckoutError('')
      setOfferEmailBelongsToAnotherAccount(false)
      if (!member) {
        openAccessModal({ ...accessState(selected ? 'session' : 'page'), section: 'offers', resumeOffer: offer.id }, guestEmail.trim())
        return
      }
      setOfferToPurchase(offer)
    }
    if (standalone) return <article className="ayana-public-offer" key={offer.id}>
      <div className="ayana-public-offer-details"><h2>{offer.name}</h2>{offer.description && <p>{offer.description}</p>}<small>{creditsLabel}{offer.validityDays ? ` · ${offer.validityDays} ${t("days validity")}` : ''} · {billingLabel}{offer.minimumCommitmentMonths ? ` · ${offer.minimumCommitmentMonths} ${t("months minimum commitment")}` : ''}</small>{!!offer.perks?.length && <small>{offer.perks.join(' · ')}</small>}</div>
      <div className="ayana-public-offer-purchase"><span className="ayana-discount-price"><strong>{price}</strong>{originalPrice && <><del>{originalPrice}</del><span className="ayana-discount-badge">−{offer.discountPercent != null ? `${offer.discountPercent}%` : new Intl.NumberFormat(locale, { style: 'currency', currency: offer.currency || 'EUR' }).format(offer.discountAmount ?? 0)} {offer.partnershipName}</span></>}</span><button type="button" onClick={openOffer}>{t("Buy")}</button></div>
    </article>
    return <article className={`booking-offer${standalone ? ' booking-offer-standalone' : ''}`} key={offer.id}>
      <div><strong>{offer.name}</strong><b><span>{price}</span>{originalPrice ? <><del>{originalPrice}</del><small className="booking-partnership-discount">−{offer.discountPercent != null ? `${offer.discountPercent}%` : new Intl.NumberFormat(locale, { style: 'currency', currency: offer.currency || 'EUR' }).format(offer.discountAmount ?? 0)} {offer.partnershipName}</small></> : null}</b></div>
      {offer.description && <p>{offer.description}</p>}
      <small>{creditsLabel}{offer.validityDays ? ` · ${offer.validityDays} ${t("days validity")}` : ''} · {billingLabel}{offer.minimumCommitmentMonths ? ` · ${offer.minimumCommitmentMonths} ${t("months minimum commitment")}` : ''}</small>
      {!!offer.perks?.length && <small>{offer.perks.join(' · ')}</small>}
      <button type="button" className="booking-offer-buy" onClick={openOffer}>{t("Buy")}<span>→</span></button>
    </article>
  }

  return <main className={activeSection === 'offers' ? 'ayana-booking is-offers' : 'ayana-booking'}>
    <header className="luna-public-header"><div className="luna-booking-title"><span className="ayana-screen-eyebrow">{schedule?.location.name || t("Schedule")}</span><h1>{activeSection === 'offers' ? t("Prices & memberships") : t("Schedule")}</h1></div>{schedule?.customer.logoIconUrl && <img className="luna-partner-logo" src={schedule.customer.logoIconUrl} alt={schedule.customer.name} />}{member && <span className="ayana-credit-badge">{member.hasUnlimitedContract ? t("unlimited") : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(member.creditBalance)} ${t("credits")}`}</span>}{!member && <button type="button" className="luna-account-button" onClick={() => openAccessModal(accessState())} aria-label={t("Sign in")} title={t("Sign in")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg></button>}{member && <button type="button" className="luna-account-button" onClick={logout} aria-label={t("Log out")} title={t("Log out")}>↪</button>}
      <label className="booking-locale">
        <select aria-label={t("Language")} value={language} onChange={(event) => changeLanguage(event.target.value === 'fr' ? 'fr' : 'en')}>
          <option value="fr" lang="fr">FR</option>
          <option value="en" lang="en">EN</option>
        </select>
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m3 6 5 5 5-5" /></svg>
      </label></header>
    {loading ? <div className="booking-loading"><span className="booking-spinner" />{t("Loading schedule…")}</div> : error ? <section className="booking-empty"><p className="booking-eyebrow">AYANA FEELNESS CLUB</p><h1>{t("Schedule unavailable")}</h1><p>{error}</p></section> : <>
      <nav className="ayana-screen-tabs planning-desktop-tabs" role="tablist" aria-label={t("Schedule and plans")}>
        <button type="button" role="tab" aria-selected={activeSection === 'planning'} className={activeSection === 'planning' ? 'is-active' : ''} onClick={() => setActiveSection('planning')}>{t("Schedule")}</button>
        <button type="button" role="tab" aria-selected={activeSection === 'offers'} className={activeSection === 'offers' ? 'is-active' : ''} onClick={() => { setActiveSection('offers'); setOffersReloadKey((value) => value + 1) }}>{t("Prices & memberships")}</button>
      </nav>
    <nav className="planning-mobile-tabs" aria-label={t("Schedule and plans")}>
        <button type="button" role="tab" aria-selected={activeSection === 'planning' && !(sessionFilter === 'booked')} className={activeSection === 'planning' && !(sessionFilter === 'booked') ? 'is-active' : ''} onClick={() => { setActiveSection('planning'); setSessionFilter('all') }}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2" /></svg>
        {t("Schedule")}</button>
        <button type="button" role="tab" aria-selected={activeSection === 'offers'} className={activeSection === 'offers' ? 'is-active' : ''} onClick={() => { setActiveSection('offers'); setOffersReloadKey((value) => value + 1) }}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h4" /></svg>
        {t("Prices")}</button>
        <button type="button" role="tab" aria-selected={activeSection === 'planning' && sessionFilter === 'booked'} className={activeSection === 'planning' && sessionFilter === 'booked' ? 'is-active' : ''} onClick={() => { setActiveSection('planning'); setSessionFilter('booked') }}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z" /></svg>
        {t("My classes")}</button>
    </nav>
      <div className="luna-public-content">
      {notice && <div className="booking-notice" role="status">{notice}</div>}

      {activeSection === 'planning' && <>
        <section className="booking-calendar-controls" aria-label={t("Choose a date and filter classes")}>
          <div className="ayana-planning-controls">
            <div className="ayana-class-filter" role="group" aria-label={t("Show classes or my bookings")}><button type="button" className={sessionFilter === 'all' ? 'is-active' : ''} aria-pressed={sessionFilter === 'all'} onClick={() => setSessionFilter('all')}>{t("All classes")}</button><button type="button" className={sessionFilter === 'booked' ? 'is-active' : ''} aria-pressed={sessionFilter === 'booked'} onClick={() => setSessionFilter('booked')}>{t("My classes")}</button></div>
            <div className="ayana-course-filter-row"><span className="ayana-filter-heading"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h8M15 6h6M3 18h6M13 18h8" /><path d="M13 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" /><path d="M11 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" /></svg>{t("Filters")}</span><label className="ayana-course-filter-pill"><select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} aria-label={t("Class type")}><option value="all">{t("All class types")}</option>{classNames.map((name) => <option value={name} key={name}>{name}</option>)}</select><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></label><button type="button" className="ayana-course-filter-reset" onClick={() => { setClassFilter('all'); setTimeFilter('all') }} aria-label={t("Reset filters")} title={t("Reset filters")}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></svg></button></div>
          </div>
          {sessionFilter === 'all' && <div className="ayana-date-strip">
              {sessionDates.map((date) => {
                const parts = formatDateParts(date)
                return <button type="button" key={date} className={date === selectedDate ? 'is-active' : ''} aria-pressed={date === selectedDate} onClick={() => selectDate(date)}>
                  <span>{parts.weekday}</span><strong>{parts.day}</strong>
                </button>
              })}
          </div>}
        </section>

        {displayedSessions.length === 0 ? <section className="booking-empty booking-day-empty">
          {!member && sessionFilter === 'booked' ? <>
            <h2>{t("Sign in to see your classes")}</h2>
            <p>{t("Find your bookings here and manage them directly from the schedule.")}</p>
            {renderAccessButtons(accessState(), 'booking-empty-action')}
          </> : <>
            <h2>{sessionFilter === 'booked' ? (t("No bookings on this day")) : (t("No classes available on this day"))}</h2>
            <p>{t("Choose another day or change the filters.")}</p>
            {sessionFilter === 'booked' && <button type="button" className="booking-empty-action" onClick={() => setSessionFilter('all')}>{t("View all classes")}</button>}
          </>}
        </section> : <div className="ayana-public-session-list">
          {displayedSessions.map((session) => {
            const alreadyBooked = booked.has(session.id)
            const booking = member?.bookings.find((item) => item.sessionId === session.id)
            const availabilityLabel = alreadyBooked
              ? (t("Booked"))
              : session.isWaitlist || session.availableSpots <= 0
                ? (t("Full"))
                : session.availableSpots <= 3
                  ? (t("{{value0}} {{value1}}", { value0: session.availableSpots, value1: (session.availableSpots === 1 ? t("spot left") : t("spots left")) }))
                  : null
            const sessionFacts = (
              <>
                <span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <path d="M2 10h20" />
                  </svg>
                  {session.creditCost} {t("credit")}{session.creditCost === 1 ? '' : 's'}
                </span>
                {availabilityLabel && <span>{availabilityLabel}</span>}
              </>
            )
            return <article className="ayana-public-session" key={session.id}>
              <div className="ayana-public-session-time"><strong>{session.localStartTime}</strong><span>{session.localEndTime}</span>{sessionFilter === 'booked' && <span>{formatDate(session.localDate)}</span>}</div>
              <div className="ayana-public-session-main">
                <div className="ayana-session-title-line"><h2>{session.name}</h2>{session.category && <span>{session.category}</span>}</div>
                <BookingCoach name={session.coachName} languages={session.coachLanguages} imageUrl={session.coachImageUrl} duration={session.duration} />
                {!(alreadyBooked && availabilityLabel) && <div className="ayana-session-facts-top">{sessionFacts}</div>}
                {session.description && <details className="ayana-session-conditions">
                  <summary>Description</summary>
                  <p className="ayana-session-description">{session.description}</p>
                </details>}
                {(session.conditions || schedule?.location.cancellationPolicy || session.minimumParticipants) && <details className="ayana-session-conditions">
                  <summary>Conditions</summary>
                  {session.conditions && <p>{session.conditions}</p>}
                  {schedule?.location.cancellationPolicy
                    ? <ul>{reservationTerms(session, schedule.location.cancellationPolicy, t).map((term) => <li key={term}>{term}</li>)}</ul>
                    : session.minimumParticipants ? <p>{t('minimum-participants', { count: session.minimumParticipants })}</p> : null}
                </details>}
              </div>
              <div className={`ayana-public-session-action${alreadyBooked ? ' has-booking' : ''}`}>
                {alreadyBooked && availabilityLabel ? <span className="ayana-booking-status">{availabilityLabel}</span> : <div className="ayana-session-facts">{sessionFacts}</div>}
                <div className={`ayana-session-book-actions${session.egymAvailable && !session.isWaitlist && !alreadyBooked ? ' has-wellpass' : ''}`}><button type="button" onClick={() => alreadyBooked && booking ? void openCancellation(session, booking.bookingId) : openBooking(session)}>{alreadyBooked ? (t("Manage / cancel")) : session.isWaitlist || session.availableSpots <= 0 ? (t("Join waitlist")) : (t("Book"))}</button>{session.egymAvailable && !session.isWaitlist && !alreadyBooked && <button type="button" className="ayana-wellpass-action" onClick={() => openWellpassBooking(session)}>EGYM / Wellpass</button>}</div>
              </div>
            </article>
          })}
        </div>}
      </>}

      {activeSection === 'offers' && <section className="ayana-public-offers">
        {offersLoading && <div className="booking-loading booking-plans-loading"><span className="booking-spinner" />{t("Loading plans…")}</div>}
        {!offersLoading && offers.length === 0 && !offersError && <div className="booking-empty booking-plans-empty"><h2>{t("No plans available")}</h2><p>{t("Plans available to purchase will appear here.")}</p></div>}
        {offersError && <div className="booking-error" role="alert">{offersError}</div>}
        {groupedOffers.map((group) => (
          <section className="ayana-offer-category" key={group.id}>
            {group.name && <h2>{group.name}</h2>}
            {group.offers.map((offer) => renderPricingOffer(offer, true))}
          </section>
        ))}
      </section>}
      </div>
    </>}

    {offerToPurchase && !accessModal && <div className="booking-overlay booking-flow-overlay" role="presentation" onClick={() => !purchasingOfferId && setOfferToPurchase(null)}><section className="booking-sheet booking-flow-panel booking-purchase-sheet" role="dialog" aria-modal="true" aria-labelledby="booking-purchase-title" onClick={(event) => event.stopPropagation()}>
      <div className="booking-flow-nav"><button type="button" disabled={Boolean(purchasingOfferId)} onClick={() => setOfferToPurchase(null)}><span aria-hidden="true">←</span>{t("Back")}</button><button type="button" aria-label={t("Close")} disabled={Boolean(purchasingOfferId)} onClick={() => setOfferToPurchase(null)}>×</button></div>
      <button type="button" className="booking-close" aria-label={t("Close")} disabled={Boolean(purchasingOfferId)} onClick={() => setOfferToPurchase(null)}>×</button>
      <p className="booking-eyebrow">{t("YOUR ORDER")}</p>
      <h2 id="booking-purchase-title">{t("Plan payment")}</h2>
      <div className="booking-recap booking-purchase-summary">
        <strong>{new Intl.NumberFormat(locale, { style: 'currency', currency: offerToPurchase.currency || 'EUR' }).format(offerToPurchase.price)}</strong>
        <b>{offerToPurchase.name}</b>
        {offerToPurchase.description && <span>{offerToPurchase.description}</span>}
        <span>{offerToPurchase.billingInterval && offerToPurchase.billingInterval !== 'ONCE' ? (t("Membership · billed {{value0}}", { value0: offerToPurchase.billingInterval.toLowerCase() })) : (t("One-time payment"))}{offerToPurchase.minimumCommitmentMonths ? ` · ${offerToPurchase.minimumCommitmentMonths} ${t("months minimum commitment")}` : ''}</span>
      </div>
      {!member ? <>
        <p className="booking-purchase-explanation">{t("Sign in to buy this plan. Your selection will be kept while you sign in.")}</p>
        {renderAccessButtons(accessState('offer'), 'booking-purchase-whatsapp')}
        {accessError && <div className="booking-error" role="alert">{accessError}</div>}
      </> : <div className="booking-purchase-account"><span>{t("Ayana account connected")}</span><strong>{[member.identity.firstName, member.identity.lastName].filter(Boolean).join(' ') || member.identity.email}</strong></div>}
      {member && !member.identity.firstName?.trim() && <label className="booking-first-name booking-purchase-field">{t("First name")}<input aria-invalid={Boolean(offerFieldErrors.firstName)} autoComplete="given-name" required maxLength={80} value={firstNameDraft} onChange={(event) => { setFirstNameDraft(event.target.value); setOfferFieldErrors((current) => ({ ...current, firstName: undefined })) }} placeholder={t("First name")} />{offerFieldErrors.firstName && <span className="booking-field-error" role="alert">{offerFieldErrors.firstName}</span>}</label>}
      {member && !member.identity.lastName?.trim() && <label className="booking-first-name booking-purchase-field">{t("Last name")}<input aria-invalid={Boolean(offerFieldErrors.lastName)} autoComplete="family-name" required maxLength={80} value={lastNameDraft} onChange={(event) => { setLastNameDraft(event.target.value); setOfferFieldErrors((current) => ({ ...current, lastName: undefined })) }} placeholder={t("Last name")} />{offerFieldErrors.lastName && <span className="booking-field-error" role="alert">{offerFieldErrors.lastName}</span>}</label>}
      {member && !member.identity.phone?.trim() && <div className="booking-purchase-field"><PhoneInput label={t("Phone number")} value={memberPhoneDraft} placeholder={t("Phone number__numero-de-telephone")} required nativeCountrySelector onValueChange={(value) => { setMemberPhoneDraft(value); setOfferFieldErrors((current) => ({ ...current, phone: undefined })) }} />{offerFieldErrors.phone && <span className="booking-field-error" role="alert">{offerFieldErrors.phone}</span>}</div>}
      {offerCheckoutError && <div className="booking-error" role="alert">{offerCheckoutError}</div>}
      {offerEmailBelongsToAnotherAccount && <button type="button" className="booking-existing-account-login" onClick={() => openAccessModal(accessState('offer'), guestEmail.trim())}>{t("Sign in to this account")}</button>}
      <div className="booking-purchase-actions">
        <button type="button" className="booking-purchase-online" disabled={Boolean(purchasingOfferId)} onClick={() => void purchaseOffer(offerToPurchase.id)}>
          {purchasingOfferId === offerToPurchase.id ? (t("Preparing payment…")) : (t("Pay online by card"))}<span>→</span>
        </button>
        {schedule?.location.paymentMethods?.terminal && <button type="button" className="booking-purchase-terminal" disabled={Boolean(purchasingOfferId)} onClick={() => void purchaseOffer(offerToPurchase.id, 'terminal')}>
          {purchasingOfferId === offerToPurchase.id ? t("Preparing payment…") : t("Pay at the studio by card")}<span>→</span>
        </button>}
      </div>
    </section></div>}

    {terminalOfferOrder && <div className="booking-terminal-payment-overlay" role="dialog" aria-modal="true" aria-labelledby="booking-terminal-payment-title">
      <section className="booking-terminal-payment-card">
        {terminalOfferPaid ? <span className="booking-terminal-payment-success" aria-hidden="true">✓</span> : <span className="booking-terminal-payment-spinner" aria-hidden="true" />}
        <h2 id="booking-terminal-payment-title">{terminalOfferPaid ? t("Payment confirmed") : t("Pay at the studio terminal")}</h2>
        <p>{terminalOfferPaid ? t("Thank you! Your plan is ready.") : t("Go to the front desk and pay for this plan by card on the payment terminal. Keep this screen open until payment.")}</p>
        {terminalOfferOrder.shortCode && <strong className="booking-terminal-payment-code">{t("Order code: {{value0}}", { value0: terminalOfferOrder.shortCode })}</strong>}
        {offerCheckoutError && <div className="booking-error" role="alert">{offerCheckoutError}</div>}
        {terminalOfferPaid
          ? <button type="button" onClick={() => { setTerminalOfferOrder(null); setTerminalOfferPaid(false) }}>{t("Continue")}</button>
          : <button type="button" disabled={cancellingTerminalOffer} onClick={() => void cancelTerminalOffer()}>
              {cancellingTerminalOffer ? t("Cancelling purchase…") : t("Cancel this purchase")}
            </button>}
      </section>
    </div>}

    {selected && member && !egymPanelOpen && !offerToPurchase && !accessModal && <div className="booking-overlay booking-flow-overlay" role="presentation" onClick={() => !submitting && setSelected(null)}><section className="booking-sheet booking-flow-panel" role="dialog" aria-modal="true" aria-labelledby="booking-confirm-title" onClick={(event) => event.stopPropagation()}>
      <div className="booking-flow-nav"><button type="button" disabled={submitting} onClick={() => setSelected(null)}><span aria-hidden="true">←</span>{t("Back to schedule")}</button><button type="button" aria-label={t("Close")} disabled={submitting} onClick={() => setSelected(null)}>×</button></div>
      <button type="button" className="booking-close" aria-label={t("Close")} disabled={submitting} onClick={() => setSelected(null)}>×</button>
      <p className="booking-eyebrow">{bookingUpsell ? (t("BOOKING CONFIRMED")) : selectedAction === 'cancel' ? (t("CANCELLATION POLICY")) : (t("BOOKING SUMMARY"))}</p>
      <h2 id="booking-confirm-title">{bookingUpsell ? (t("You’re booked!")) : selectedAction === 'cancel' ? (t("Cancel this booking?")) : (t("Confirm this class?"))}</h2>
      <div className="booking-recap"><strong>{selected.name}</strong><span>{formatDate(selected.localDate)} · {selected.localStartTime}–{selected.localEndTime}</span><span>{schedule?.location.name}</span>{selectedAction === 'book' && <span>{selected.creditCost} {t("credit(s)")}</span>}{selected.description && <p className="booking-recap-description">{selected.description}</p>}{selected.conditions && <p>{selected.conditions}</p>}{selectedAction === 'book' && schedule?.location.cancellationPolicy && <ul className="booking-recap-terms">{reservationTerms(selected, schedule.location.cancellationPolicy, t).map((term) => <li key={term}>{term}</li>)}</ul>}</div>
      {member && selectedAction === 'book' && !member.identity.firstName?.trim() && <label className="booking-first-name">{t("Your first name")}<input autoComplete="given-name" maxLength={80} value={firstNameDraft} onChange={(event) => setFirstNameDraft(event.target.value)} placeholder={t("First name")} /></label>}
      {bookingUpsell ? <>
        <p className="booking-upsell-confirmation">{t("Your confirmation was sent to your linked channels. You can bring these items for class or buy them from the studio shop.")}</p>
        {schedule?.location.cancellationPolicy && <ul className="booking-recap-terms booking-upsell-terms">{reservationTerms(selected, schedule.location.cancellationPolicy, t).map((term) => <li key={term}>{term}</li>)}</ul>}
        <section className="booking-class-products" aria-label={t("Products for this class")}>
          <div className="booking-class-products-heading">
            <p className="booking-eyebrow">{t("FOR YOUR CLASS")}</p>
            <h2>{t("For {{value0}}", { value0: bookingUpsell.className })}</h2>
          </div>
          <div className="booking-class-products-list">
            {bookingUpsell.products.map((product) => {
              const lowestPrice = Math.min(...product.variants.map((variant) => variant.price))
              return <article className="booking-class-product" key={product.id}>
                <div className="booking-class-product-copy">
                  <span className={`booking-class-product-kind ${product.kind === 'REQUIRED' ? 'required' : ''}`}>
                    {product.kind === 'REQUIRED' ? (t("Required")) : (t("Recommended"))}
                  </span>
                  <strong>{product.name}</strong>
                  {product.description && <p>{product.description}</p>}
                  {product.variants.length > 1 && <small>{t("Multiple options available")}</small>}
                </div>
                <div className="booking-class-product-action">
                  <b>{t("From ")}{new Intl.NumberFormat(locale, { style: 'currency', currency: product.currency || 'EUR' }).format(lowestPrice)}</b>
                  <a href={product.orderUrl} target="_blank" rel="noreferrer">{t("View in shop")}<span>↗</span></a>
                </div>
              </article>
            })}
          </div>
        </section>
      </> : !member && !egymPanelOpen ? <div className="booking-auth-hint"><p>{t("Sign in to book this class.")}</p>{renderAccessButtons(accessState('session'), 'booking-whatsapp-cta')}{accessError && <div className="booking-error" role="alert">{accessError}</div>}</div>
        : selectedAction === 'cancel' ? <div className="booking-cancellation-policy">
          {quoteLoading ? <p>{t("Checking cancellation policy…")}</p> : cancellationQuote ? <>
            {cancellationQuote.isLate
              ? <p className="booking-policy-warning">{t("This cancellation is within the {{value0}}-hour late cancellation window.", { value0: cancellationQuote.lateCancelWindowHours })}</p>
              : <p>{t("This cancellation is outside the penalty window.")}</p>}
            {cancellationQuote.creditsToReturn > 0 && <p>{t("{{value0}} credit(s) will be returned.", { value0: cancellationQuote.creditsToReturn })}</p>}
            {cancellationQuote.bookingCreditsRetained > 0 && <p>{t("{{value0}} booking credit(s) will be retained as a penalty.", { value0: cancellationQuote.bookingCreditsRetained })}</p>}
            {cancellationQuote.extraPenaltyCredits > 0 && <p>{t("{{value0}} additional credit(s) will be deducted.", { value0: cancellationQuote.extraPenaltyCredits })}</p>}
            {cancellationQuote.penaltyAmount > 0 && <p>{t("A {{value0}} {{value1}} fee applies. Contact the studio to cancel.", { value0: cancellationQuote.penaltyAmount.toFixed(2), value1: cancellationQuote.currency })}</p>}
            {cancellationQuote.canCancel && <p className="booking-confirm-hint">{t("Confirm only if you really want to cancel this class.")}</p>}
          </> : null}
        </div>
        : needsCredits ? <div className="booking-offers">
          <div className="booking-no-credit"><strong>{t("Not enough credits")}</strong><span>{t("This class requires {{value0}} credit(s). Your balance is {{value1}}. Here are the plans available to buy.", { value0: selected.creditCost, value1: selectedClassBalance?.credits ?? 0 })}</span></div>
          {offersLoading && <p className="booking-confirm-hint">{t("Loading plans…")}</p>}
          {!offersLoading && offers.length === 0 && !offersError && <p className="booking-confirm-hint">{t("No plans are currently available to buy for this studio.")}</p>}
          {offers.map((offer) => renderPricingOffer(offer))}
          {offersError && <div className="booking-error" role="alert">{offersError}</div>}
        </div>
        : <p className="booking-confirm-hint">{t("Your booking will be confirmed after you submit.")}</p>}
      {!bookingUpsell && selectedAction === 'book' && selected.egymAvailable && !selected.isWaitlist && <section className="booking-egym-section">
        <button type="button" className="booking-egym-action" aria-expanded={egymPanelOpen} onClick={() => {
          setEgymPanelOpen((open) => !open)
          setEgymEmail(member?.identity.email ?? guestEmail)
          setBookingError('')
          setEgymError('')
        }}>{egymPanelOpen ? (t("Close Wellpass")) : (t("Reserve with Wellpass"))}<span>{egymPanelOpen ? '−' : '→'}</span></button>
      </section>}
      {bookingError && <div className="booking-error" role="alert">{bookingError}</div>}
      <div className={`booking-sheet-actions${bookingUpsell ? ' booking-sheet-actions-done' : ''}`}>{bookingUpsell ? <button type="button" className="booking-confirm" onClick={() => { setBookingUpsell(null); setSelected(null) }}>{t("Done")}</button> : <><button type="button" className="booking-cancel" disabled={submitting} onClick={() => setSelected(null)}>{selectedAction === 'cancel' ? (t("Keep booking")) : (t("Close"))}</button>{member && selectedAction === 'cancel' && cancellationQuote?.canCancel && <button type="button" className="booking-confirm booking-danger" disabled={submitting || quoteLoading} onClick={() => void cancelBooking()}>{submitting ? (t("Cancelling…")) : (t("Confirm cancellation"))}</button>}{member && selectedAction === 'book' && <button type="button" className="booking-confirm" disabled={submitting || needsCredits || (!member.identity.firstName?.trim() && !firstNameDraft.trim())} onClick={() => void createBooking()}>{submitting ? (t("Booking…")) : (t("Confirm booking"))}</button>}</>}</div>
    </section></div>}

    {selected && egymPanelOpen && !offerToPurchase && !accessModal && <div className="booking-overlay luna-wellpass-backdrop" role="presentation" onClick={() => { if (!submitting) { setEgymPanelOpen(false); setSelected(null) } }}><section className="booking-sheet ayana-wellpass-sheet" role="dialog" aria-modal="true" aria-labelledby="booking-wellpass-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="booking-close ayana-sheet-close" aria-label={t("Close")} disabled={submitting} onClick={() => { setEgymPanelOpen(false); setSelected(null) }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg></button><div className="ayana-grab" aria-hidden="true" />
      <h2 id="booking-wellpass-title">{t("Reserve with Wellpass")}</h2>
      <div className="ayana-booking-recap"><strong>{selected.name}</strong><span>{formatDate(selected.localDate)} · {selected.localStartTime}–{selected.localEndTime}</span>{schedule?.location.name && <span>{schedule.location.name}</span>}</div>
      <div className="ayana-wellpass-fields">
        <label>{t("Wellpass code")}<input autoComplete="off" value={egymCode} onChange={(event) => setEgymCode(event.target.value)} /></label>
        {(!member?.identity.email?.trim()) && <label>{t("Email")}<input type="email" autoComplete="email" maxLength={254} value={member ? egymEmail : guestEmail} onChange={(event) => member ? setEgymEmail(event.target.value) : updateGuestDraft('email', event.target.value)} /></label>}
        {!member && <><label>{t("First name")}<input autoComplete="given-name" maxLength={80} value={guestFirstName} onChange={(event) => updateGuestDraft('firstName', event.target.value)} /></label><label>{t("Last name")}<input autoComplete="family-name" maxLength={80} value={guestLastName} onChange={(event) => updateGuestDraft('lastName', event.target.value)} /></label></>}
        {member && !member.identity.firstName?.trim() && <label>{t("First name")}<input autoComplete="given-name" maxLength={80} value={firstNameDraft} onChange={(event) => setFirstNameDraft(event.target.value)} /></label>}
      </div>
      {egymError && <div className="ayana-error" role="alert">{egymError}</div>}
      <div className="ayana-booking-confirm-actions"><button type="button" className="ayana-secondary-action" disabled={submitting} onClick={() => { setEgymPanelOpen(false); setSelected(null) }}>{t("Close")}</button><button type="button" className="ayana-primary-action ayana-wellpass-confirm" disabled={submitting} onClick={() => void confirmEgymBooking()}>{submitting ? t("Checking…") : t("Confirm with Wellpass")}</button></div>
    </section></div>}

    {bookingConfirmation && <div className="booking-overlay booking-flow-overlay" role="presentation" onClick={() => setBookingConfirmation(null)}><section className="booking-sheet booking-flow-panel booking-success-sheet" role="dialog" aria-modal="true" aria-labelledby="booking-success-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="booking-close" aria-label={t("Close")} onClick={() => setBookingConfirmation(null)}>×</button>
      <p className="booking-eyebrow">{schedule?.location.name ?? 'AYANA'}</p>
      <span className="booking-success-mark" aria-hidden="true">✓</span>
      <h2 id="booking-success-title">{t("Your booking is confirmed!")}</h2>
      <div className="booking-success-summary">
        <strong>{bookingConfirmation.session.name}</strong>
        <span>{new Date(`${bookingConfirmation.session.localDate}T${bookingConfirmation.session.localStartTime}:00`).toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span>
        <span>{schedule?.location.name}</span>
        {bookingConfirmation.session.conditions && <p>{bookingConfirmation.session.conditions}</p>}
      </div>
      <p className="booking-success-email">{t("A confirmation email was sent to {{value0}}.", { value0: bookingConfirmation.email })}</p>
      {bookingConfirmation.terms.length > 0 && <ul className="booking-success-terms">{bookingConfirmation.terms.map((term) => <li key={term}>{term}</li>)}</ul>}
      <button type="button" className="booking-confirm booking-success-done" onClick={() => setBookingConfirmation(null)}>{t("Back to schedule")}</button>
    </section></div>}

    {accessModal && <div className="booking-overlay luna-auth-backdrop" role="presentation" onClick={() => !emailAccessLoading && setAccessModal(null)}><section className="booking-sheet ayana-login-sheet" role="dialog" aria-modal="true" aria-labelledby="booking-access-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="booking-close ayana-sheet-close" aria-label={t("Close")} disabled={emailAccessLoading} onClick={() => setAccessModal(null)}>×</button>
      <div className="ayana-grab" aria-hidden="true" />{schedule?.customer.logoIconUrl && <img className="ayana-mark" src={schedule.customer.logoIconUrl} alt={schedule.customer.name} />}
      <h2 id="booking-access-title">{t("Sign in or sign up")}</h2><p className="ayana-login-subtitle">{t("Book classes, manage bookings and order coffee ahead.")}</p>
      {accessModal.view === 'code' ? <form className="ayana-code-step" onSubmit={(event) => void verifyEmailAccessCode(event)}>
        <h3>{t("Check your email")}</h3><p>{t("Enter the 6-digit code sent to {{value0}}.", { value0: accessModal.email })}<br />{t("Check your spam folder")}</p>
        <label htmlFor="booking-login-code">{t("Verification code")}</label><input id="booking-login-code" className="ayana-code-input" inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={6} maxLength={6} pattern="[0-9]{6}" value={accessCode} onChange={(event) => setAccessCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
        <button type="submit" className="ayana-send-link" disabled={emailAccessLoading || accessCode.length !== 6}>{emailAccessLoading ? t("Verifying…") : t("Sign in")}</button>
        {accessError && <p className="ayana-login-error" role="alert">{accessError}</p>}
        <div className="ayana-code-links"><button type="button" disabled={emailAccessLoading} onClick={() => { setAccessPasswordMode(true); setAccessModal({ ...accessModal, view: 'email' }) }}>{t("Enter my password")}</button><button type="button" disabled={emailAccessLoading} onClick={() => void requestEmailAccessCode()}>{t("Resend code")}</button><button type="button" disabled={emailAccessLoading} onClick={() => { setAccessCode(''); setAccessModal({ ...accessModal, view: 'email', verificationId: undefined }) }}>{t("Use a different email")}</button></div>
      </form> : <>
        <div className="ayana-auth-actions">{schedule?.location.whatsappNumber && <button type="button" disabled={Boolean(accessLoading)} onClick={() => void openAccessLink('WHATSAPP', accessModal.state)}>{t("Continue with WhatsApp")}<span>↗</span></button>}{schedule?.location.telegramBotUsername && <button type="button" disabled={Boolean(accessLoading)} onClick={() => void openAccessLink('TELEGRAM', accessModal.state)}>{t("Continue with Telegram")}<span>↗</span></button>}</div>
        <div className="ayana-divider"><span>{t("Or by email")}</span></div>
        <form className="luna-auth-form" onSubmit={(event) => void (accessPasswordMode ? loginWithPassword(event) : requestEmailAccessCode(event))}>
          <label htmlFor="booking-login-email">{t("Email address")}</label><input id="booking-login-email" type="email" autoComplete="email" autoFocus required maxLength={254} value={accessEmail} onChange={(event) => { setAccessEmail(event.target.value); if (accessProfileRequired) { setAccessProfileRequired(false); setAccessFirstName(''); setAccessLastName(''); setAccessPhone(''); setAccessFieldErrors({}) } }} />
          {accessProfileRequired && <div className="ayana-login-profile-fields"><p>{t("Complete your details to create your Ayana account.")}</p><label htmlFor="booking-login-first-name">{t("First name")}</label><input id="booking-login-first-name" aria-invalid={Boolean(accessFieldErrors.firstName)} autoComplete="given-name" value={accessFirstName} onChange={(event) => setAccessFirstName(event.target.value)} />{accessFieldErrors.firstName && <p className="ayana-login-error">{accessFieldErrors.firstName}</p>}<label htmlFor="booking-login-last-name">{t("Last name")}</label><input id="booking-login-last-name" aria-invalid={Boolean(accessFieldErrors.lastName)} autoComplete="family-name" value={accessLastName} onChange={(event) => setAccessLastName(event.target.value)} />{accessFieldErrors.lastName && <p className="ayana-login-error">{accessFieldErrors.lastName}</p>}<PhoneInput label={t("Phone number")} value={accessPhone} placeholder={t("Phone number__numero-de-telephone")} nativeCountrySelector compactCountrySelector controlLayout="wide-number" onValueChange={setAccessPhone} />{accessFieldErrors.phone && <p className="ayana-login-error">{accessFieldErrors.phone}</p>}</div>}
          {accessPasswordMode && <><label htmlFor="booking-login-password">{t("Password")}</label><input id="booking-login-password" type="password" autoComplete="current-password" required minLength={6} value={accessPassword} onChange={(event) => setAccessPassword(event.target.value)} /></>}
          <button type="submit" className="ayana-send-link" disabled={emailAccessLoading}>{accessPasswordMode ? t("Sign in") : (emailAccessLoading ? t("Sending…") : t("Send code"))}</button>
          {!accessProfileRequired && <button className="ayana-login-method-link" type="button" disabled={emailAccessLoading} onClick={() => { setAccessPasswordMode(!accessPasswordMode); setAccessPassword(''); setAccessError('') }}>{accessPasswordMode ? t("Receive a code") : t("Enter my password")}</button>}
          {accessError && <p className="ayana-login-error" role="alert">{accessError}</p>}
        </form>
      </>}
    </section></div>}
    {emailVerificationOpen && <div className="booking-overlay booking-flow-overlay" role="presentation" onClick={() => !emailVerificationLoading && setEmailVerificationOpen(false)}><section className="booking-sheet booking-flow-panel booking-access-sheet" role="dialog" aria-modal="true" aria-labelledby="booking-email-verification-title" onClick={(event) => event.stopPropagation()}>
      <div className="booking-flow-nav"><button type="button" disabled={emailVerificationLoading} onClick={() => setEmailVerificationOpen(false)}><span aria-hidden="true">←</span>{t('Back to schedule')}</button><button type="button" aria-label={t('Close')} disabled={emailVerificationLoading} onClick={() => setEmailVerificationOpen(false)}>×</button></div>
      <button type="button" className="booking-close" aria-label={t('Close')} disabled={emailVerificationLoading} onClick={() => setEmailVerificationOpen(false)}>×</button>
      <h2 id="booking-email-verification-title">{t('Verify your account email')}</h2>
      {!emailVerificationSent ? <form className="booking-access-form" onSubmit={(event) => void requestMemberEmailVerification(event)}>
        <p>{t('Enter the correct email address. We’ll send a 6-digit code to confirm it and update your account.')}</p>
        <label className="booking-first-name">{t('Email')}<input type="email" autoComplete="email" autoFocus required maxLength={254} value={emailVerificationEmail} onChange={(event) => setEmailVerificationEmail(event.target.value)} placeholder={t('name@example.com')} /></label>
        <button type="submit" className="booking-confirm" disabled={emailVerificationLoading}>{emailVerificationLoading ? t('Sending…') : t('Send verification code')}</button>
      </form> : <form className="booking-access-form" onSubmit={(event) => void verifyMemberEmail(event)}>
        <p>{t('Enter the 6-digit code sent to {{value0}}.', { value0: emailVerificationEmail })}</p>
        <label className="booking-first-name">{t('Verification code')}<input inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={6} maxLength={6} pattern="[0-9]{6}" value={emailVerificationCode} onChange={(event) => setEmailVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>
        <button type="submit" className="booking-confirm" disabled={emailVerificationLoading || emailVerificationCode.length !== 6}>{emailVerificationLoading ? t('Verifying…') : t('Verify email address')}</button>
        <button type="button" className="booking-cancel" disabled={emailVerificationLoading} onClick={() => { setEmailVerificationSent(false); setEmailVerificationId(''); setEmailVerificationCode(''); setEmailVerificationError('') }}>{t('Use a different email')}</button>
      </form>}
      {emailVerificationError && <div className="booking-error" role="alert">{emailVerificationError}</div>}
    </section></div>}
  </main>
}

export function BookingPortalPage() { return <BookingPortalRoute /> }

function BookingPortalNotFound() {
  const { t } = useTranslation('bookingPortal')
  return <main className="ayana-booking"><section className="booking-empty"><h1>Ayana</h1><p>{t('schedule-link-incomplete')}</p></section></main>
}

export function BookingPortalApp() {
  return <BrowserRouter><Routes><Route path="/:customerSlug/:locationSlug" element={<BookingPortalRoute />} /><Route path="*" element={<BookingPortalNotFound />} /></Routes></BrowserRouter>
}
