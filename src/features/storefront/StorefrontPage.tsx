import { apiFetch } from '../../lib/api-fetch'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { PhoneInput } from '@/components/ui/phone-input'
import { createPublicAccessLink, type PublicAccessChannel } from '@/lib/public-access'
import './storefront.css'
import '../public-luna-theme.css'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api'
const CART_KEY = 'ayana-storefront-cart'

type ProductOption = { id: string; name: string; price: number }
type ModifierGroup = { id: string; name: string; required: boolean; minSelect: number; maxSelect: number; options: ProductOption[] }
type Variant = { id: string; label: string; price: number; originalPrice?: number; discountPercent?: number; stock: number; available: boolean }
type Product = { id: string; name: string; description?: string | null; categoryId?: string; category: string; imageUrl?: string | null; discountPercent?: number; partnershipName?: string; variants: Variant[]; modifierGroups: ModifierGroup[] }
type StoreCategory = { id: string; name: string; imageUrl?: string | null; productCount: number }
type PrefillChoice = { product: Product; variant?: Variant; options: Record<string, string[]>; quantity: number; missingOption: boolean }
type Catalog = { customer: { name: string; slug: string; logoUrl?: string | null; logoIconUrl?: string | null }; location: { name: string; slug: string; whatsappNumber?: string | null; telegramBotUsername?: string | null }; currency: string; acceptsProductOrders?: boolean; paymentMethods?: { online: boolean; terminal: boolean }; categories?: StoreCategory[]; products: Product[] }
type CartLine = { key: string; productId: string; name: string; variantId: string; variantLabel: string; unitPrice: number; quantity: number; modifierIds: string[]; modifierNames: string[]; modifierTotal: number }
type Identity = { token?: string; firstName?: string; lastName?: string; email?: string; phone?: string }
type StorefrontLanguage = 'fr' | 'en'
type StoreAccessModal = { view: 'choose' | 'email' | 'code'; state: Record<string, unknown>; email?: string; verificationId?: string }
const STORE_LANGUAGE_KEY = 'ayana-storefront-language'

function readStorefrontLanguage(): StorefrontLanguage {
  try {
    const saved = localStorage.getItem(STORE_LANGUAGE_KEY)
    if (saved === 'fr' || saved === 'en') return saved
  } catch { /* use browser language when storage is unavailable */ }
  return (navigator.languages?.[0] ?? navigator.language ?? 'fr').toLowerCase().startsWith('en') ? 'en' : 'fr'
}

function sessionKey(customerSlug: string, locationSlug: string) {
  return `ayana-storefront-session:${customerSlug}:${locationSlug}`
}

function guestDraftKey(customerSlug: string, locationSlug: string) {
  return `ayana-storefront-guest:${customerSlug}:${locationSlug}`
}

function checkoutResumeKey(customerSlug: string, locationSlug: string) {
  return `ayana-storefront-resume-checkout:${customerSlug}:${locationSlug}`
}

function readGuestDraft(customerSlug: string, locationSlug: string) {
  try {
    const draft = JSON.parse(localStorage.getItem(guestDraftKey(customerSlug, locationSlug)) ?? '{}') as { firstName?: unknown; email?: unknown; phone?: unknown }
    return {
      firstName: typeof draft.firstName === 'string' ? draft.firstName : '',
      email: typeof draft.email === 'string' ? draft.email : '',
      phone: typeof draft.phone === 'string' ? draft.phone : '',
    }
  } catch { return { firstName: '', email: '', phone: '' } }
}

function whatsappReturnKey(customerSlug: string, locationSlug: string) {
  return `ayana-storefront-whatsapp-return:${customerSlug}:${locationSlug}`
}

function readIdentity(customerSlug: string, locationSlug: string): Identity {
  try { return JSON.parse(localStorage.getItem(sessionKey(customerSlug, locationSlug)) ?? '{}') as Identity } catch { return {} }
}

function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (digits.length < 8 || digits.length > 15) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

function readCart(): CartLine[] {
  try { return JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as CartLine[] } catch { return [] }
}

function money(value: number, currency: string, language: StorefrontLanguage) {
  return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : 'en-GB', { style: 'currency', currency }).format(value)
}

function categoryEmoji(name: string) {
  const normalized = name.toLocaleLowerCase()
  if (/matcha/.test(normalized)) return '🍵'
  if (/coffee|café|cafe/.test(normalized)) return '☕'
  if (/tea|thé|the|infusion/.test(normalized)) return '🫖'
  if (/good|merch|accessor/.test(normalized)) return '🛍️'
  return '✨'
}

function productEmoji(category: string, name: string) {
  const normalized = `${category} ${name}`.toLocaleLowerCase()
  if (/matcha/.test(normalized)) return '🍵'
  if (/coffee|café|cafe|espresso|latte|cappuccino|americano/.test(normalized)) return '☕'
  if (/tea|thé|the|infusion/.test(normalized)) return '🫖'
  if (/good|merch|sock|chaussette|tote|gourde/.test(normalized)) return '🛍️'
  return '✨'
}

function StorefrontRoute() {
  const { customerSlug = '', locationSlug = '' } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [language, setLanguage] = useState<StorefrontLanguage>(readStorefrontLanguage)
  const [whatsappReturnUrl, setWhatsappReturnUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [category, setCategory] = useState(() => searchParams.get('category') ?? 'Tout')
  const [showCategoryListing, setShowCategoryListing] = useState(() => searchParams.has('category') || searchParams.has('categoryId'))
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [variantId, setVariantId] = useState('')
  const [selectedProductQuantity, setSelectedProductQuantity] = useState(1)
  const [selectedProductQuantityDraft, setSelectedProductQuantityDraft] = useState('1')
  const [editingCartKey, setEditingCartKey] = useState<string | null>(null)
  const [pendingPrefillItems, setPendingPrefillItems] = useState<PrefillChoice[]>([])
  const [isPrefillSelection, setIsPrefillSelection] = useState(false)
  const [prefillHadUnresolved, setPrefillHadUnresolved] = useState(false)
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string[]>>({})
  const [optionError, setOptionError] = useState('')
  const [cart, setCart] = useState<CartLine[]>(readCart)
  const [orderNote, setOrderNote] = useState('')
  const [orderNoteOpen, setOrderNoteOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'terminal'>('online')
  const [terminalOrder, setTerminalOrder] = useState<{ shortCode?: string } | null>(null)
  const [identity, setIdentity] = useState<Identity>(() => readIdentity(customerSlug, locationSlug))
  const [checkoutFirstName, setCheckoutFirstName] = useState(() => readIdentity(customerSlug, locationSlug).firstName ?? readGuestDraft(customerSlug, locationSlug).firstName)
  const [successContact, setSuccessContact] = useState(() => {
    const saved = readIdentity(customerSlug, locationSlug)
    const draft = readGuestDraft(customerSlug, locationSlug)
    return { firstName: saved.firstName ?? draft.firstName, email: saved.email ?? draft.email, phone: saved.phone ?? draft.phone }
  })
  const [successContactLoading, setSuccessContactLoading] = useState(false)
  const [successContactLoaded, setSuccessContactLoaded] = useState(false)
  const [successAccountExists, setSuccessAccountExists] = useState(false)
  const [successContactSaved, setSuccessContactSaved] = useState(false)
  const [successContactError, setSuccessContactError] = useState('')
  const handledProductLink = useRef('')
  const handledCartLink = useRef('')
  const [submitting, setSubmitting] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [accessLoading, setAccessLoading] = useState<PublicAccessChannel | null>(null)
  const [accessError, setAccessError] = useState('')
  const [accessModal, setAccessModal] = useState<StoreAccessModal | null>(null)
  const [accessEmail, setAccessEmail] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [emailAccessLoading, setEmailAccessLoading] = useState(false)
  const isFrench = language === 'fr'
  const tr = (fr: string, en: string) => isFrench ? fr : en
  const changeLanguage = (nextLanguage: StorefrontLanguage) => {
    setLanguage(nextLanguage)
    try { localStorage.setItem(STORE_LANGUAGE_KEY, nextLanguage) } catch { /* language still changes for this visit */ }
  }
  const storeBasePath = location.pathname.startsWith('/store/') ? `/store/${customerSlug}/${locationSlug}` : `/${customerSlug}/${locationSlug}`
  const openAccessLink = async (channel: PublicAccessChannel, extraState: Record<string, unknown> = {}) => {
    setAccessLoading(channel)
    setAccessError('')
    const modalState = accessModal?.state ?? {}
    const resumeCheckout = extraState.resumeCheckout === true || modalState.resumeCheckout === true || checkoutOpen || cartOpen
    if (resumeCheckout) {
      try { localStorage.setItem(checkoutResumeKey(customerSlug, locationSlug), String(Date.now())) } catch { /* the return URL also carries resumeCheckout */ }
    }
    try {
      const url = await createPublicAccessLink({
        apiUrl: API_URL,
        customerSlug,
        locationSlug,
        destination: 'STORE',
        channel,
        language,
        state: { category, ...modalState, resumeCheckout, ...extraState },
      })
      window.location.assign(url)
    } catch (reason) {
      if (resumeCheckout) {
        try { localStorage.removeItem(checkoutResumeKey(customerSlug, locationSlug)) } catch { /* ignore unavailable storage */ }
      }
      setAccessError(reason instanceof Error ? reason.message : tr('Impossible de préparer le lien.', 'Could not prepare the link.'))
      setAccessLoading(null)
    }
  }
  const openAccessModal = (state: Record<string, unknown>) => {
    const resumeCheckout = checkoutOpen || cartOpen || state.resumeCheckout === true
    setCartOpen(false)
    setCheckoutOpen(false)
    setAccessError('')
    setAccessEmail(state.returnToSuccess === true ? successContact.email : '')
    setAccessCode('')
    setAccessModal({ view: 'choose', state: { category, ...state, resumeCheckout } })
  }
  const logoutFromStore = () => {
    try { localStorage.removeItem(sessionKey(customerSlug, locationSlug)) } catch { /* clear the in-memory session even when storage is unavailable */ }
    setIdentity({})
    setCheckoutOpen(false)
    setAccessModal(null)
    setAccessError('')
  }
  const requestEmailAccessCode = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (!accessModal) return
    setEmailAccessLoading(true)
    setAccessError('')
    try {
      const response = await apiFetch(`${API_URL}/public-access/email/request`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customerSlug,
          locationSlug,
          destination: 'STORE',
          email: accessEmail.trim(),
          language,
          state: accessModal.state,
        }),
      })
      const payload = await response.json().catch(() => ({})) as { verificationId?: string; message?: string | string[] }
      if (!response.ok || !payload.verificationId) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || tr('Impossible d’envoyer le code.', 'Could not send the code.'))
      setAccessCode('')
      setAccessModal({ ...accessModal, view: 'code', email: accessEmail.trim(), verificationId: payload.verificationId })
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : tr('Impossible d’envoyer le code.', 'Could not send the code.'))
    } finally {
      setEmailAccessLoading(false)
    }
  }
  const verifyEmailAccessCode = async (event: React.FormEvent<HTMLFormElement>) => {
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
      if (!response.ok || !payload.url) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || tr('Code incorrect ou expiré.', 'The code is incorrect or expired.'))
      window.location.assign(payload.url)
    } catch (reason) {
      setAccessError(reason instanceof Error ? reason.message : tr('Code incorrect ou expiré.', 'The code is incorrect or expired.'))
    } finally {
      setEmailAccessLoading(false)
    }
  }
  const renderAccessButtons = (buttonClass: string, state: Record<string, unknown> = {}) => <div className="store-access-buttons">
    <button type="button" className={buttonClass} disabled={Boolean(accessLoading) || emailAccessLoading} onClick={() => openAccessModal(state)}>{tr('Se connecter', 'Sign in')} <span>→</span></button>
  </div>
  const orderCode = searchParams.get('code')?.trim()
  const successOrderId = searchParams.get('orderId')?.trim() ?? ''
  const successSessionId = searchParams.get('session_id')?.trim() ?? searchParams.get('sessionId')?.trim() ?? ''
  const stripeEmailLocked = accessModal?.state.returnToSuccess === true && Boolean(successContact.email.trim())
  const renderAccessModal = () => {
    if (!accessModal) return null
    return <div className="store-overlay luna-auth-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !emailAccessLoading && !accessLoading) setAccessModal(null) }}><section className="store-sheet ayana-login-sheet" role="dialog" aria-modal="true" aria-labelledby="store-access-title">
      <button type="button" className="sheet-close ayana-sheet-close" aria-label={tr('Fermer', 'Close')} disabled={emailAccessLoading || Boolean(accessLoading)} onClick={() => setAccessModal(null)}>×</button><div className="ayana-grab" aria-hidden="true" />{catalog?.customer.logoIconUrl && <img className="ayana-mark" src={catalog.customer.logoIconUrl} alt="" />}
      <h2 id="store-access-title">{isFrench ? `Connecte-toi à ton compte ${catalog?.customer.name ?? ''}` : `Sign in to your ${catalog?.customer.name ?? ''} account`}</h2><p className="ayana-login-subtitle">{tr('Retrouve ton compte et tes commandes', 'Access your account and orders')}</p>
      {accessModal.view === 'code' ? <form className="ayana-code-step" onSubmit={(event) => void verifyEmailAccessCode(event)}><h3>{tr('Vérifie ton e-mail', 'Check your email')}</h3><p>{tr(`Saisis le code à 6 chiffres envoyé à ${accessModal.email}.`, `Enter the 6-digit code sent to ${accessModal.email}.`)}<br />{tr('Vérifie aussi tes indésirables.', 'Check your spam folder too.')}</p><label htmlFor="store-login-code">{tr('Code de vérification', 'Verification code')}</label><input id="store-login-code" className="ayana-code-input" inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={6} maxLength={6} pattern="[0-9]{6}" value={accessCode} onChange={(event) => setAccessCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /><button type="submit" className="ayana-send-link" disabled={emailAccessLoading || accessCode.length !== 6}>{emailAccessLoading ? tr('Vérification…', 'Verifying…') : tr('Se connecter', 'Sign in')}</button>{accessError && <p className="ayana-login-error" role="alert">{accessError}</p>}<div className="ayana-code-links"><button type="button" disabled={emailAccessLoading} onClick={() => void requestEmailAccessCode()}>{tr('Renvoyer le code', 'Resend code')}</button><button type="button" disabled={emailAccessLoading} onClick={() => { setAccessCode(''); setAccessModal({ ...accessModal, view: 'email', verificationId: undefined }) }}>{tr('Changer d’adresse e-mail', 'Use a different email')}</button></div></form> : <><div className="ayana-auth-actions">{catalog?.location.whatsappNumber && <button type="button" disabled={Boolean(accessLoading)} onClick={() => void openAccessLink('WHATSAPP')}>{tr('Continuer avec WhatsApp', 'Continue with WhatsApp')}<span>↗</span></button>}{catalog?.location.telegramBotUsername && <button type="button" disabled={Boolean(accessLoading)} onClick={() => void openAccessLink('TELEGRAM')}>{tr('Continuer avec Telegram', 'Continue with Telegram')}<span>↗</span></button>}</div><div className="ayana-divider"><span>{tr('OU PAR E-MAIL', 'OR BY EMAIL')}</span></div><form className="luna-auth-form" onSubmit={(event) => void requestEmailAccessCode(event)}><label htmlFor="store-login-email">{tr('E-mail', 'Email')}</label><input id="store-login-email" type="email" autoComplete="email" autoFocus={!stripeEmailLocked} readOnly={stripeEmailLocked} required maxLength={254} value={accessEmail} onChange={(event) => setAccessEmail(event.target.value)} placeholder="adresse@exemple.com" /><button type="submit" className="ayana-send-link" disabled={emailAccessLoading}>{emailAccessLoading ? tr('Envoi…', 'Sending…') : tr('Recevoir un code', 'Send me a code')}</button>{accessError && <p className="ayana-login-error" role="alert">{accessError}</p>}</form></>}
    </section></div>
  }

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
  }, [cart])

  const updateGuestDraft = (value: string) => {
    const current = readGuestDraft(customerSlug, locationSlug)
    const next = { ...current, firstName: value }
    setCheckoutFirstName(value)
    try { localStorage.setItem(guestDraftKey(customerSlug, locationSlug), JSON.stringify(next)) } catch { /* checkout remains usable without browser storage */ }
  }

  useEffect(() => {
    const savedIdentity = readIdentity(customerSlug, locationSlug)
    const draft = readGuestDraft(customerSlug, locationSlug)
    setIdentity(savedIdentity)
    setCheckoutFirstName(savedIdentity.firstName ?? draft.firstName)
    setCategory(searchParams.get('category') ?? 'Tout')
    setShowCategoryListing(searchParams.has('category') || searchParams.has('categoryId'))
  }, [customerSlug, locationSlug])

  useEffect(() => {
    if (!location.pathname.endsWith('/success')) return
    localStorage.removeItem(CART_KEY)
    localStorage.removeItem(guestDraftKey(customerSlug, locationSlug))
    setCart([])
  }, [customerSlug, location.pathname, locationSlug])

  useEffect(() => {
    if (!location.pathname.endsWith('/success') || !successOrderId || !successSessionId) return
    let active = true
    apiFetch(`${API_URL}/storefront/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/success-details?${new URLSearchParams({ orderId: successOrderId, sessionId: successSessionId })}`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({})) as { firstName?: string; email?: string; phone?: string; accountExists?: boolean; message?: string | string[] }
        if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || tr('Impossible de charger tes coordonnées.', 'Could not load your contact details.'))
        return payload
      })
      .then((details) => {
        if (!active) return
        setSuccessContact((current) => ({
          firstName: details.firstName || current.firstName,
          email: details.email || current.email,
          phone: details.phone || current.phone,
        }))
        if (details.email) setAccessEmail(details.email)
        setSuccessAccountExists(details.accountExists === true)
        setSuccessContactLoaded(true)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setSuccessContactError(reason instanceof Error ? reason.message : tr('Impossible de charger tes coordonnées.', 'Could not load your contact details.'))
        setSuccessContactLoaded(true)
      })
    return () => { active = false }
  }, [customerSlug, location.pathname, locationSlug, successOrderId, successSessionId, isFrench])

  useEffect(() => {
    let active = true
    setLoading(true)
    const token = readIdentity(customerSlug, locationSlug).token
    const query = token ? `?token=${encodeURIComponent(token)}` : ''
    apiFetch(`${API_URL}/storefront/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 ? tr('Cette boutique est introuvable.', 'This shop could not be found.') : tr('Impossible de charger la boutique.', 'Could not load the shop.'))
        return await response.json() as Catalog
      })
      .then((result) => { if (active) { setCatalog(result); setError('') } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : tr('Une erreur est survenue.', 'Something went wrong.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [customerSlug, identity.token, locationSlug])

  useEffect(() => {
    if (!catalog) return
    const variants = new Map(catalog.products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }] as const)))
    setCart((current) => current.map((line) => {
      const currentCatalogItem = variants.get(line.variantId)
      if (!currentCatalogItem) return line
      return {
        ...line,
        name: currentCatalogItem.product.name,
        variantLabel: currentCatalogItem.variant.label,
        unitPrice: currentCatalogItem.variant.price + line.modifierTotal,
      }
    }))
  }, [catalog])

  useEffect(() => {
    if (!location.pathname.endsWith('/success')) return
    const key = whatsappReturnKey(customerSlug, locationSlug)
    let storedUrl = ''
    try { storedUrl = sessionStorage.getItem(key) ?? '' } catch { /* automatic WhatsApp return is unavailable when session storage is blocked */ }
    const returnUrl = storedUrl
    if (!returnUrl) return
    setWhatsappReturnUrl(returnUrl)
    const redirect = window.setTimeout(() => {
      try { sessionStorage.removeItem(key) } catch { /* the return link can expire naturally with the tab */ }
      window.location.assign(returnUrl)
    }, 900)
    return () => window.clearTimeout(redirect)
  }, [customerSlug, location.pathname, locationSlug])

  useEffect(() => {
    const url = new URL(window.location.href)
    const token = url.searchParams.get('token') ?? new URLSearchParams(url.hash.replace(/^#/, '')).get('token')
    const resumeKey = checkoutResumeKey(customerSlug, locationSlug)
    let resumeTimestamp = 0
    try {
      resumeTimestamp = Number(localStorage.getItem(resumeKey))
      localStorage.removeItem(resumeKey)
    } catch { /* use the resume flag in the access URL if storage is unavailable */ }
    const hasRecentLocalResume = Number.isFinite(resumeTimestamp) && resumeTimestamp > 0 && Date.now() - resumeTimestamp <= 15 * 60 * 1000
    const resumeCheckout = url.searchParams.get('resumeCheckout') === '1' || hasRecentLocalResume
    const clearResumeCheckout = () => {
      const currentUrl = new URL(window.location.href)
      currentUrl.searchParams.delete('resumeCheckout')
      window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`)
    }
    if (!token) {
      if (resumeCheckout) {
        setCheckoutOpen(true)
        setCheckoutError('')
        clearResumeCheckout()
      }
      return
    }
    localStorage.removeItem(sessionKey(customerSlug, locationSlug))
    setIdentity({})
    url.searchParams.delete('token')
    url.hash = ''
    window.history.replaceState({}, '', `${url.pathname}${url.search}`)
    apiFetch(`${API_URL}/storefront/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/session`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
    }).then(async (response) => {
      if (!response.ok) throw new Error(tr('Le lien personnalisé a expiré. Tu peux poursuivre ta commande en invité.', 'Your personal link has expired. You can continue as a guest.'))
      return await response.json() as { storeToken: string; identity: Omit<Identity, 'token'> }
    }).then((session) => {
      const next = { ...session.identity, token: session.storeToken }
      localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(next))
      setIdentity(next)
      setCheckoutFirstName(next.firstName ?? '')
      if (resumeCheckout) {
        setCheckoutError('')
        setCheckoutOpen(true)
        clearResumeCheckout()
      }
    }).catch((reason: unknown) => {
      setCheckoutError(reason instanceof Error ? reason.message : tr('Le lien personnalisé a expiré.', 'Your personal link has expired.'))
      if (resumeCheckout) {
        setCheckoutOpen(true)
        clearResumeCheckout()
      }
    })
  }, [customerSlug, isFrench, locationSlug])

  useEffect(() => {
    if (searchParams.get('payment') === 'cancelled') {
      setCheckoutError(tr('Le paiement n’a pas été terminé. Votre panier est toujours là.', 'Payment was not completed. Your cart is still here.'))
      setCheckoutOpen(true)
    }
  }, [isFrench, searchParams])

  const categoryCards = useMemo(() => {
    if (catalog?.categories?.length) return catalog.categories
    const seen = new Set<string>()
    return (catalog?.products ?? []).flatMap((product) => {
      if (seen.has(product.category)) return []
      seen.add(product.category)
      return [{ id: product.categoryId ?? product.category, name: product.category, imageUrl: null, productCount: catalog?.products.filter((item) => item.category === product.category).length ?? 0 }]
    })
  }, [catalog])
  const categories = useMemo(() => ['Tout', ...new Set(categoryCards.map((item) => item.name))], [categoryCards])
  useEffect(() => {
    if (!showCategoryListing) return
    const target = category === 'Tout' ? document.querySelector<HTMLElement>('.ayana-product-category-section') : document.getElementById(`store-category-${encodeURIComponent(category)}`)
    const frame = requestAnimationFrame(() => target?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [category, showCategoryListing, catalog])
  const selectedVariant = selectedProduct?.variants.find((variant) => variant.id === variantId)
  const selectedModifierIds = Object.values(selectedOptions).flat()
  const selectedModifierOptions = selectedProduct?.modifierGroups.flatMap((group) => group.options.filter((option) => selectedModifierIds.includes(option.id))) ?? []
  const selectedUnitPrice = (selectedVariant?.price ?? 0) + selectedModifierOptions.reduce((sum, option) => sum + option.price, 0)
  const totalCount = cart.reduce((sum, line) => sum + line.quantity, 0)
  const total = cart.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  const currency = catalog?.currency ?? 'EUR'
  const terminalAvailable = catalog?.paymentMethods?.terminal === true

  const openProduct = (product: Product) => {
    if (catalog?.acceptsProductOrders === false) return
    setSelectedProduct(product)
    setEditingCartKey(null)
    setIsPrefillSelection(false)
    setPendingPrefillItems([])
    setPrefillHadUnresolved(false)
    setVariantId(product.variants.find((item) => item.available)?.id ?? '')
    setSelectedProductQuantity(1)
    setSelectedProductQuantityDraft('1')
    setSelectedOptions({})
    setOptionError('')
  }

  const showPrefillChoice = (choice: PrefillChoice) => {
    setSelectedProduct(choice.product)
    const availableVariants = choice.product.variants.filter((item) => item.available)
    setVariantId(choice.variant?.id ?? (availableVariants.length === 1 ? availableVariants[0].id : ''))
    setSelectedProductQuantity(choice.quantity)
    setSelectedProductQuantityDraft(String(choice.quantity))
    setSelectedOptions(choice.options)
    setEditingCartKey(null)
    setIsPrefillSelection(true)
    setOptionError(choice.missingOption
      ? tr('Une option demandée n’a pas été reconnue. Vérifie les choix ci-dessous.', 'A requested option could not be matched. Review the choices below.')
      : '')
  }

  const skipPrefillChoice = () => {
    const [next, ...remaining] = pendingPrefillItems
    setPendingPrefillItems(remaining)
    if (next) {
      showPrefillChoice(next)
      return
    }
    setSelectedProduct(null)
    setIsPrefillSelection(false)
    setCartOpen(true)
    if (prefillHadUnresolved) setCheckoutError(tr('Un autre article demandé n’a pas été reconnu.', 'Another requested item could not be matched.'))
    setPrefillHadUnresolved(false)
  }

  const editCartLine = (line: CartLine) => {
    const product = catalog?.products.find((item) => item.id === line.productId)
    if (!product) return
    setSelectedProduct(product)
    setVariantId(line.variantId)
    setSelectedProductQuantity(line.quantity)
    setSelectedProductQuantityDraft(String(line.quantity))
    setEditingCartKey(line.key)
    setSelectedOptions(Object.fromEntries(product.modifierGroups.map((group) => [
      group.id,
      group.options.filter((option) => line.modifierIds.includes(option.id)).map((option) => option.id),
    ])))
    setOptionError('')
    setCartOpen(false)
  }

  const closeProduct = () => {
    if (isPrefillSelection) {
      skipPrefillChoice()
      return
    }
    const returnToCart = editingCartKey !== null
    setSelectedProduct(null)
    setEditingCartKey(null)
    setOptionError('')
    if (returnToCart) setCartOpen(true)
  }

  useEffect(() => {
    const productId = searchParams.get('productId')
    if (!catalog || !productId || handledProductLink.current === productId) return
    const product = catalog.products.find((item) => item.id === productId)
    handledProductLink.current = productId
    if (product) openProduct(product)
    const url = new URL(window.location.href)
    url.searchParams.delete('productId')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [catalog, searchParams])

  const normalizeCatalogLabel = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  useEffect(() => {
    if (!catalog) return
    const requestedCategoryId = searchParams.get('categoryId')
    if (requestedCategoryId) {
      const categoryProduct = catalog.products.find((product) => product.categoryId === requestedCategoryId)
      if (categoryProduct) { setCategory(categoryProduct.category); setShowCategoryListing(true) }
    }
    const encodedCart = searchParams.get('cart')
    const cartLinkKey = `${searchParams.get('token') ?? ''}:${encodedCart ?? ''}`
    if (!encodedCart || handledCartLink.current === cartLinkKey) return
    handledCartLink.current = cartLinkKey
      let requested: Array<{ productId?: string; productName?: string; variantName?: string; modifierNames?: string[]; quantity?: number; isComplete?: boolean }> = []
    try {
      const parsed = JSON.parse(encodedCart)
      if (Array.isArray(parsed)) requested = parsed.slice(0, 10)
    } catch { /* ignore malformed public cart state */ }
    const additions: CartLine[] = []
    const incompleteItems: PrefillChoice[] = []
    let unresolved = false
    for (const item of requested) {
      const name = normalizeCatalogLabel(String(item.productName ?? ''))
      const product = item.productId
        ? catalog.products.find((candidate) => candidate.id === item.productId)
        : (() => {
            const productMatches = catalog.products.filter((candidate) => {
              const productName = normalizeCatalogLabel(candidate.name)
              return productName === name || (name.length > 2 && (productName.includes(name) || name.includes(productName)))
            })
            return productMatches.length === 1 ? productMatches[0] : undefined
          })()
      if (!product) { unresolved = true; continue }
      const availableVariants = product.variants.filter((variant) => variant.available)
      const variantQuery = normalizeCatalogLabel(String(item.variantName ?? ''))
      const variantMatches = variantQuery
        ? availableVariants.filter((variant) => {
            const label = normalizeCatalogLabel(variant.label)
            return label === variantQuery || label.includes(variantQuery) || variantQuery.includes(label)
          })
        : availableVariants.length === 1 ? availableVariants : []
      const variant = variantMatches.length === 1 ? variantMatches[0] : undefined
      const quantity = Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0 ? Math.min(Number(item.quantity), 50) : 1
      const selected: Record<string, string[]> = {}
      let missingOption = false
      for (const modifierName of Array.isArray(item.modifierNames) ? item.modifierNames : []) {
        const modifierQuery = normalizeCatalogLabel(String(modifierName))
        const matches = product.modifierGroups.flatMap((group) => group.options
          .filter((option) => {
            const label = normalizeCatalogLabel(option.name)
            return label === modifierQuery || (modifierQuery.length > 2 && (label.includes(modifierQuery) || modifierQuery.includes(label)))
          })
          .map((option) => ({ group, option })))
        if (matches.length === 1) {
          const { group, option } = matches[0]
          selected[group.id] = group.maxSelect === 1 ? [option.id] : [...(selected[group.id] ?? []), option.id].slice(0, group.maxSelect)
        } else if (modifierQuery) missingOption = true
      }
      const hasRequiredChoice = product.modifierGroups.some((group) => (selected[group.id]?.length ?? 0) < group.minSelect)
      const completeFromLink = typeof item.isComplete === 'boolean' ? item.isComplete : Boolean(variant && !missingOption && !hasRequiredChoice)
      if (!completeFromLink || !variant || missingOption || hasRequiredChoice) {
        incompleteItems.push({ product, variant, options: selected, quantity, missingOption })
        continue
      }
      const modifierOptions = product.modifierGroups.flatMap((group) => group.options.filter((option) => selected[group.id]?.includes(option.id)))
      const modifierIds = modifierOptions.map((option) => option.id).sort()
      const modifierNames = modifierOptions.map((option) => option.name)
      const modifierTotal = modifierOptions.reduce((sum, option) => sum + option.price, 0)
      additions.push({
        key: `${variant.id}:${modifierIds.join(',')}`, productId: product.id, name: product.name,
        variantId: variant.id, variantLabel: variant.label, unitPrice: variant.price + modifierTotal,
        quantity, modifierIds, modifierNames, modifierTotal,
      })
    }
    if (additions.length) {
      setCart((current) => {
        const next = [...current]
        for (const line of additions) {
          const existing = next.find((candidate) => candidate.key === line.key)
          if (existing) {
            const index = next.findIndex((candidate) => candidate.key === line.key)
            next[index] = { ...existing, quantity: existing.quantity + line.quantity }
          }
          else next.push(line)
        }
        return next
      })
    }
    setPrefillHadUnresolved(unresolved)
    if (additions.length && !incompleteItems.length && !unresolved) {
      setCheckoutError('')
      setCartOpen(true)
    }
    if (incompleteItems.length) {
      setPendingPrefillItems(incompleteItems.slice(1))
      showPrefillChoice(incompleteItems[0])
    } else if (unresolved) {
      setCheckoutError(tr('Un article demandé n’a pas pu être reconnu. Vérifie le catalogue avant le paiement.', 'A requested item could not be matched. Please check the catalog before checkout.'))
      setCartOpen(true)
    }
    const url = new URL(window.location.href)
    url.searchParams.delete('cart')
    url.searchParams.delete('categoryId')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [catalog, searchParams])

  const toggleOption = (group: ModifierGroup, option: ProductOption) => {
    setSelectedOptions((current) => {
      const chosen = current[group.id] ?? []
      const next = chosen.includes(option.id)
        ? chosen.filter((id) => id !== option.id)
        : group.maxSelect === 1
          ? [option.id]
          : chosen.length < group.maxSelect ? [...chosen, option.id] : chosen
      return { ...current, [group.id]: next }
    })
    setOptionError('')
  }

  const addSelectedProduct = () => {
    if (catalog?.acceptsProductOrders === false) return
    if (!/^[1-9]\d*$/.test(selectedProductQuantityDraft) || Number(selectedProductQuantityDraft) > 50) return
    if (!selectedProduct || !selectedVariant?.available) return
    const missing = selectedProduct.modifierGroups.find((group) => (selectedOptions[group.id]?.length ?? 0) < group.minSelect)
    if (missing) { setOptionError(`Choisis une option pour « ${missing.name} ».`); return }
    const modifierIds = selectedModifierOptions.map((option) => option.id).sort()
    const modifierNames = selectedModifierOptions.map((option) => option.name)
    const modifierTotal = selectedModifierOptions.reduce((sum, option) => sum + option.price, 0)
    if (Math.round((selectedVariant.price + modifierTotal) * 100) < 0) {
      setOptionError(tr('Les options ne peuvent pas réduire le prix sous 0 €.', 'Options cannot reduce the price below zero.'))
      return
    }
    const key = `${selectedVariant.id}:${modifierIds.join(',')}`
    const updatedLine: CartLine = {
      key, productId: selectedProduct.id, name: selectedProduct.name, variantId: selectedVariant.id,
      variantLabel: selectedVariant.label, unitPrice: selectedVariant.price + modifierTotal,
      quantity: selectedProductQuantity, modifierIds, modifierNames, modifierTotal,
    }
    setCart((current) => {
      if (editingCartKey) {
        const editedIndex = current.findIndex((line) => line.key === editingCartKey)
        const remaining = current.filter((line) => line.key !== editingCartKey)
        const sameSelection = remaining.find((line) => line.key === key)
        if (sameSelection) return remaining.map((line) => line.key === key ? { ...line, quantity: line.quantity + selectedProductQuantity } : line)
        const insertionIndex = editedIndex < 0 ? remaining.length : Math.min(editedIndex, remaining.length)
        return [...remaining.slice(0, insertionIndex), updatedLine, ...remaining.slice(insertionIndex)]
      }
      const existing = current.find((line) => line.key === key)
      if (existing) return current.map((line) => line.key === key ? { ...line, quantity: line.quantity + selectedProductQuantity } : line)
      return [...current, updatedLine]
    })
    if (isPrefillSelection) {
      const [next, ...remaining] = pendingPrefillItems
      setPendingPrefillItems(remaining)
      if (next) {
        showPrefillChoice(next)
      } else {
        setSelectedProduct(null)
        setIsPrefillSelection(false)
        setCartOpen(true)
        if (prefillHadUnresolved) setCheckoutError(tr('Un autre article demandé n’a pas été reconnu.', 'Another requested item could not be matched.'))
        setPrefillHadUnresolved(false)
      }
    } else {
      setSelectedProduct(null)
      setEditingCartKey(null)
      if (editingCartKey) setCartOpen(true)
    }
  }

  const updateQuantity = (key: string, delta: number) => setCart((current) => current
    .map((line) => line.key === key ? { ...line, quantity: line.quantity + delta } : line)
    .filter((line) => line.quantity > 0))

  const submitCheckout = async (event: React.FormEvent<HTMLFormElement>, selectedMethod: 'online' | 'terminal' = 'online') => {
    event.preventDefault()
    if (catalog?.acceptsProductOrders === false) {
      setCheckoutError(tr('La commande de produits est momentanément indisponible dans ce studio.', 'Product ordering is temporarily unavailable at this location.'))
      return
    }
    setPaymentMethod(selectedMethod)
    setCheckoutError('')
    if (!identity.firstName?.trim() && !checkoutFirstName.trim()) {
      setCheckoutError(tr('Indique ton prénom pour continuer.', 'Enter your first name to continue.'))
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch(`${API_URL}/storefront/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/checkout`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(identity.token
            ? { token: identity.token, ...(!identity.firstName?.trim() ? { firstName: checkoutFirstName.trim() } : {}) }
            : { firstName: checkoutFirstName.trim() }),
          paymentMethod: selectedMethod,
          language,
          ...(orderNote.trim() ? { note: orderNote.trim() } : {}),
          items: cart.map((line) => ({ variantId: line.variantId, quantity: line.quantity, modifierIds: line.modifierIds })),
        }),
      })
      const payload = await response.json().catch(() => ({})) as { checkoutUrl?: string; storeToken?: string; orderId?: string; shortCode?: string; paymentMethod?: string; awaitingPayment?: boolean; whatsappConnected?: boolean; message?: string | string[] }
      const terminalQueued = selectedMethod === 'terminal' && payload.paymentMethod === 'terminal' && payload.awaitingPayment === true
      if (!response.ok || (selectedMethod === 'terminal' ? !terminalQueued : !payload.checkoutUrl)) {
        const message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message
        throw new Error(message || tr('Impossible de préparer le paiement. Vérifie le panier et réessaie.', 'Could not prepare payment. Check your cart and try again.'))
      }
      const nextIdentity = {
        ...(identity.token ? identity : {}),
        firstName: identity.firstName?.trim() || checkoutFirstName.trim(),
        ...(payload.storeToken ?? identity.token ? { token: payload.storeToken ?? identity.token } : { token: undefined }),
      }
      localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextIdentity))
      if (terminalQueued) {
        setCart([])
        setOrderNote('')
        localStorage.removeItem(guestDraftKey(customerSlug, locationSlug))
        setCartOpen(false)
        setCheckoutOpen(false)
        setTerminalOrder({ shortCode: payload.shortCode })
        setSubmitting(false)
        return
      }
      if (!payload.checkoutUrl) throw new Error(tr('Stripe n’a pas renvoyé de lien de paiement.', 'Stripe did not return a payment link.'))
      const returnMessage = isFrench
        ? `Bonjour, je viens de terminer le paiement de ma commande${payload.shortCode ? ` #${payload.shortCode}` : ''} chez ${catalog?.location.name ?? 'Ayana'}.`
        : `Hello, I have just completed payment for my order${payload.shortCode ? ` #${payload.shortCode}` : ''} at ${catalog?.location.name ?? 'Ayana'}.`
      const returnUrl = whatsappLink(catalog?.location.whatsappNumber, returnMessage)
      const returnKey = whatsappReturnKey(customerSlug, locationSlug)
      try {
        sessionStorage.removeItem(returnKey)
        if (payload.whatsappConnected && returnUrl) sessionStorage.setItem(returnKey, returnUrl)
      } catch { /* automatic WhatsApp return is unavailable when session storage is blocked */ }
      window.location.assign(payload.checkoutUrl)
    } catch (reason) {
      setCheckoutError(reason instanceof Error ? reason.message : tr('Une erreur est survenue. Réessaie.', 'Something went wrong. Please try again.'))
      setSubmitting(false)
    }
  }

  const handleCheckoutSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const requestedMethod = submitter?.dataset.paymentMethod
    void submitCheckout(event, requestedMethod === 'terminal' ? 'terminal' : 'online')
  }

  const saveSuccessContact = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSuccessContactError('')
    setSuccessContactSaved(false)
    setSuccessContactLoading(true)
    try {
      const response = await apiFetch(`${API_URL}/storefront/${encodeURIComponent(customerSlug)}/${encodeURIComponent(locationSlug)}/success-contact`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: successOrderId,
          sessionId: successSessionId,
          firstName: successContact.firstName.trim(),
          ...(successContact.email.trim() ? { email: successContact.email.trim() } : {}),
          ...(successContact.phone.trim() ? { phone: successContact.phone.trim() } : {}),
        }),
      })
      const payload = await response.json().catch(() => ({})) as { identity?: { firstName?: string; email?: string; phone?: string }; message?: string | string[] }
      if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || tr('Impossible d’enregistrer tes coordonnées.', 'Could not save your contact details.'))
      const saved = payload.identity ?? successContact
      setSuccessContact({ firstName: saved.firstName ?? '', email: saved.email ?? '', phone: saved.phone ?? '' })
      setSuccessContactSaved(true)
      setSuccessAccountExists(true)
      const nextIdentity = { ...identity, firstName: saved.firstName, email: saved.email, phone: saved.phone }
      setIdentity(nextIdentity)
      try {
        localStorage.setItem(sessionKey(customerSlug, locationSlug), JSON.stringify(nextIdentity))
        localStorage.setItem(guestDraftKey(customerSlug, locationSlug), JSON.stringify(saved))
      } catch { /* the contact is saved on the account even if browser storage is unavailable */ }
    } catch (reason) {
      setSuccessContactError(reason instanceof Error ? reason.message : tr('Une erreur est survenue.', 'Something went wrong.'))
    } finally {
      setSuccessContactLoading(false)
    }
  }

  if (location.pathname.endsWith('/success')) {
    return <main className="ayana-store"><header className="store-topbar">{catalog?.customer.logoUrl && <img className="ayana-logo" src={catalog.customer.logoUrl} alt={catalog.customer.name} />}<LanguageSelector language={language} onChange={changeLanguage} /></header><section className="store-success"><div className="success-mark">✓</div><p className="store-eyebrow">{tr('Commande', 'Order')}</p><h1>{tr('Merci pour ta commande !', 'Thank you for your order!')}</h1><p>{whatsappReturnUrl ? tr('Ton paiement est confirmé. Tu retournes sur WhatsApp pour retrouver ta conversation.', 'Your payment is confirmed. You are returning to WhatsApp to continue your conversation.') : tr('Ton paiement est confirmé.', 'Your payment is confirmed.')}</p>{orderCode && <strong className="success-code">{orderCode}</strong>}
      {successOrderId && successSessionId && !identity.token && <section className="success-follow-card">
        <h2>{tr('Suivre ta commande', 'Follow your order')}</h2>
        <p>{tr('Retrouve ta commande avec ton compte Ayana.', 'Find your order with your Ayana account.')}</p>
        {successContactLoaded && successAccountExists ? <div className="success-account-details">
          <p className="success-account-linked">{tr('Compte Ayana déjà associé à cette commande', 'Ayana account already linked to this order')}</p>
          <div className="success-account-fields">
            {successContact.firstName && <div className="success-account-field"><span>{tr('Prénom', 'First name')}</span><strong>{successContact.firstName}</strong></div>}
            {successContact.email && <div className="success-account-field"><span>{tr('E-mail utilisé pour le paiement Stripe', 'Email used for Stripe payment')}</span><strong>{successContact.email}</strong></div>}
          </div>
        </div> : <form className="success-contact-form" onSubmit={(event) => void saveSuccessContact(event)}>
          <label>{tr('Prénom', 'First name')}<input autoComplete="given-name" required value={successContact.firstName} onChange={(event) => setSuccessContact((current) => ({ ...current, firstName: event.target.value }))} /></label>
          <label>{tr('E-mail', 'Email')}<input type="email" autoComplete="email" required={!successContact.phone.trim()} readOnly={successContactLoaded && Boolean(successContact.email.trim())} value={successContact.email} onChange={(event) => setSuccessContact((current) => ({ ...current, email: event.target.value }))} /></label>
          <PhoneInput label={tr('Téléphone', 'Phone')} value={successContact.phone} placeholder={tr('Numéro de téléphone', 'Phone number')} required={!successContact.email.trim()} nativeCountrySelector onValueChange={(value) => setSuccessContact((current) => ({ ...current, phone: value }))} />
          <small>{tr('Renseigne au moins un e-mail ou un téléphone.', 'Enter at least an email address or phone number.')}</small>
          <button className="success-contact-submit" type="submit" disabled={successContactLoading || !successContactLoaded}>{successContactLoading ? tr('Enregistrement…', 'Saving…') : tr('Enregistrer mes coordonnées', 'Save my details')}</button>
          {successContactSaved && <p className="success-contact-saved" role="status">{tr('C’est enregistré. Ta commande est associée à ces coordonnées.', 'Saved. Your order is linked to these contact details.')}</p>}
          {successContactError && <p className="store-form-error" role="alert">{successContactError}</p>}
        </form>}
        <div className="success-connect"><span>{tr('Ou connecte-toi à ton compte', 'Or sign in to your account')}</span>{renderAccessButtons('success-connect-login', { orderId: successOrderId, sessionId: successSessionId, code: orderCode, returnToSuccess: true })}</div>
      </section>}
      {identity.token && <section className="success-follow-card success-follow-connected"><h2>{tr('Tu es connecté·e', 'You’re connected')}</h2><p>{tr('Ta commande est associée à ton compte Ayana.', 'Your order is linked to your Ayana account.')}</p><strong>{[identity.firstName, identity.lastName].filter(Boolean).join(' ') || identity.email || identity.phone}</strong><button type="button" className="store-account-logout" aria-label={tr('Se déconnecter', 'Sign out')} title={tr('Se déconnecter', 'Sign out')} onClick={logoutFromStore}>↪</button></section>}
      {accessError && <p className="store-form-error" role="alert">{accessError}</p>}{whatsappReturnUrl && <a className="store-secondary-link" href={whatsappReturnUrl}>{tr('Retourner sur WhatsApp', 'Return to WhatsApp')} ↗</a>}<a className="store-secondary-link" href={storeBasePath}>{tr('Retour à la boutique', 'Back to the shop')}</a>{renderAccessModal()}</section></main>
  }

  if (loading) return <main className="ayana-store"><div className="store-loading"><span className="store-spinner" />{tr('Ouverture de la boutique…', 'Opening the shop…')}</div></main>
  if (error || !catalog) return <main className="ayana-store"><header className="store-topbar">{catalog?.customer.logoUrl && <img className="ayana-logo" src={catalog.customer.logoUrl} alt={catalog.customer.name} />}<LanguageSelector language={language} onChange={changeLanguage} /></header><section className="store-empty"><h1>{tr('Boutique indisponible', 'Shop unavailable')}</h1><p>{error || tr('Cette boutique ne peut pas être affichée pour le moment.', 'This shop is currently unavailable.')}</p></section></main>

  return (
    <main className="ayana-store">
      <header className="store-topbar">
        {showCategoryListing && <button className="store-back" type="button" onClick={() => { setCategory('Tout'); setShowCategoryListing(false) }} aria-label={tr('Retour aux catégories', 'Back to categories')}>←</button>}
        {catalog.customer.logoUrl && <button className="ayana-logo-link" type="button" onClick={() => { setCategory('Tout'); setShowCategoryListing(false) }} aria-label={tr('Accueil boutique', 'Shop home')}><img className="ayana-logo" src={catalog.customer.logoUrl} alt={catalog.customer.name} /></button>}
        <div className="luna-store-heading"><span className="ayana-screen-eyebrow">{catalog.location.name}</span><h1>{tr('Boutique', 'Store')}</h1></div>
        <LanguageSelector language={language} onChange={changeLanguage} />
        {!identity.token ? <button type="button" className="luna-store-login" onClick={() => openAccessModal({})} aria-label={tr('Se connecter', 'Sign in')} title={tr('Se connecter', 'Sign in')}>♙</button> : <button type="button" className="luna-store-login" onClick={logoutFromStore} aria-label={tr('Se déconnecter', 'Sign out')} title={tr('Se déconnecter', 'Sign out')}>↪</button>}
        {catalog.acceptsProductOrders !== false && <button className="store-cart-top" onClick={() => setCartOpen(true)} aria-label={`${tr('Ouvrir le panier', 'Open cart')}, ${totalCount}`}>🛒 <b>{totalCount}</b></button>}
      </header>
      {catalog.acceptsProductOrders === false && <div className="store-notice" role="status">{tr('La boutique ne prend pas de commandes à emporter pour le moment. Réessaie un peu plus tard.', 'The shop is not taking pickup orders right now. Please try again later.')}</div>}
      {checkoutError && !checkoutOpen && <div className="store-notice">{checkoutError}</div>}
      {!showCategoryListing ? <section className="luna-order-home">
        <h1 className="ayana-order-heading">{isFrench ? 'Qu’est-ce qui te ferait envie ?' : 'What are you craving?'}</h1>
        <div className="ayana-order-category-grid">
          {categoryCards.map((item) => {
            const imageUrl = item.imageUrl || catalog.products.find((product) =>
              (product.categoryId === item.id || product.category === item.name) && product.imageUrl,
            )?.imageUrl
            return <button className={`ayana-order-category-card ${imageUrl ? 'has-image' : 'has-emoji'}`} type="button" key={item.id} onClick={() => { setCategory(item.name); setShowCategoryListing(true) }}>
              {imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : <span className="ayana-order-category-emoji" aria-hidden="true">{categoryEmoji(item.name)}</span>}
              <span className="ayana-order-category-name">{item.name}</span><span className="ayana-order-category-arrow" aria-hidden="true">→</span>
            </button>
          })}
        </div>
        <button className="ayana-order-browse-all" type="button" onClick={() => { setCategory('Tout'); setShowCategoryListing(true) }}>{tr('Tout voir', 'Browse everything')} <span>→</span></button>
      </section> : <>
      <div className="ayana-order-filter-bar"><nav className="ayana-order-categories" aria-label={tr('Catégories', 'Categories')}>
        {categories.map((item) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => { setCategory(item); setShowCategoryListing(true) }}>{item === 'Tout' ? tr('Tout', 'All') : item}</button>)}
      </nav></div>
      <div className="ayana-product-categories">
      {categoryCards.map((item) => <section className="ayana-product-category-section" id={`store-category-${encodeURIComponent(item.name)}`} key={item.id}>
      <h2>{item.name}</h2><div className="ayana-product-list">
        {catalog.products.filter((product) => product.categoryId === item.id || product.category === item.name).map((product) => {
          const availablePrices = product.variants.filter((variant) => variant.available).map((variant) => variant.price)
          const startPrice = availablePrices.length ? Math.min(...availablePrices) : Number.POSITIVE_INFINITY
          const hasPriceChoices = product.variants.filter((variant) => variant.available).length > 1 || product.modifierGroups.some((group) => group.options.some((option) => option.price !== 0))
          return <article className="ayana-product-card" key={product.id}>
            <button type="button" className="ayana-product-card-action" aria-label={`${tr('Ajouter au panier', 'Add to cart')} ${product.name}`} disabled={catalog.acceptsProductOrders === false || !Number.isFinite(startPrice)} onClick={() => openProduct(product)} />
            {product.imageUrl ? <img src={product.imageUrl} alt="" loading="lazy" /> : <span className="ayana-product-emoji" aria-hidden="true">{productEmoji(product.category, product.name)}</span>}
            <div><h3>{product.name}</h3>{product.description && <p>{product.description}</p>}{product.discountPercent ? <span className="ayana-discount-badge">−{product.discountPercent}% {product.partnershipName}</span> : null}<span className="ayana-discount-price"><strong>{Number.isFinite(startPrice) ? <>{hasPriceChoices ? `${tr('À partir de', 'From')} ` : ''}{money(startPrice, currency, language)}</> : tr('Indisponible', 'Unavailable')}</strong>{Number.isFinite(startPrice) && product.variants.some((variant) => variant.available && variant.originalPrice != null) ? <del>{money(Math.min(...product.variants.filter((variant) => variant.available).map((variant) => variant.originalPrice ?? variant.price)), currency, language)}</del> : null}</span></div>
            <span className="ayana-product-card-add" aria-hidden="true">+</span>
          </article>
        })}
      </div></section>)}
      {!catalog.products.length && <div className="store-empty"><h2>{tr('Aucun article disponible', 'No items available')}</h2><p>{tr('La sélection de cette catégorie arrive bientôt.', 'Items in this category will be available soon.')}</p></div>}
      </div>
      </>}

      {catalog.acceptsProductOrders !== false && totalCount > 0 && <button className="ayana-cart-bar" onClick={() => setCartOpen(true)}><span>{tr('Voir mon panier', 'View cart')} · {totalCount} {tr(totalCount > 1 ? 'articles' : 'article', totalCount > 1 ? 'items' : 'item')}</span><strong>{money(total, currency, language)}</strong><span>→</span></button>}

      {selectedProduct && <div className="store-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeProduct() }}><section className="store-sheet ayana-product-sheet" role="dialog" aria-modal="true" aria-label={selectedProduct.name}>
        <button className="sheet-close" onClick={closeProduct} aria-label={tr('Fermer', 'Close')}>×</button>
        <div className="store-grab" aria-hidden="true" />
        {selectedProduct.imageUrl && <img className="ayana-product-sheet-image" src={selectedProduct.imageUrl} alt="" />}
        <h2>{selectedProduct.name}<span className="ayana-discount-price"><strong>{money(selectedUnitPrice, currency, language)}</strong>{selectedVariant?.originalPrice != null && selectedVariant.originalPrice > selectedVariant.price && <del>{money(selectedVariant.originalPrice, currency, language)}</del>}</span></h2>{selectedProduct.description && <p className="sheet-description">{selectedProduct.description}</p>}
        <label className="product-quantity-field">{tr('Quantité', 'Quantity')}<input type="number" min={1} max={50} step={1} value={selectedProductQuantityDraft} onChange={(event) => { const next = event.target.value; setSelectedProductQuantityDraft(next); if (/^[1-9]\d*$/.test(next) && Number(next) <= 50) setSelectedProductQuantity(Number(next)) }} /></label>
        {selectedProduct.variants.length > 1 && <fieldset className="ayana-option-group"><legend>{tr('Choisis ton format', 'Choose a size')}</legend>{selectedProduct.variants.map((variant) => <label key={variant.id}><input type="radio" name="product-variant" checked={variantId === variant.id} disabled={!variant.available} onChange={() => setVariantId(variant.id)} /><span>{variant.label}</span><strong>{variant.available ? money(variant.price, currency, language) : tr('Épuisé', 'Sold out')}</strong>{variant.originalPrice != null && <del>{money(variant.originalPrice, currency, language)}</del>}</label>)}</fieldset>}
        {selectedProduct.modifierGroups.map((group) => <fieldset className="ayana-option-group" key={group.id}><legend>{group.name}{group.required || group.minSelect > 0 ? ' *' : ''}</legend>{group.options.map((option) => <label key={option.id}><input type={group.maxSelect === 1 && group.minSelect > 0 ? 'radio' : 'checkbox'} name={group.id} checked={(selectedOptions[group.id] ?? []).includes(option.id)} onChange={() => toggleOption(group, option)} /><span>{option.name}</span><strong>{option.price > 0 ? `+ ${money(option.price, currency, language)}` : option.price < 0 ? `− ${money(Math.abs(option.price), currency, language)}` : ''}</strong></label>)}</fieldset>)}
        {optionError && <p className="store-form-error">{optionError}</p>}{selectedUnitPrice < 0 && <p className="store-form-error">{tr('Les options ne peuvent pas réduire le prix sous 0 €.', 'Options cannot reduce the price below zero.')}</p>}<button className="store-primary product-sheet-primary" disabled={!selectedVariant?.available || selectedUnitPrice < 0 || !/^[1-9]\d*$/.test(selectedProductQuantityDraft) || Number(selectedProductQuantityDraft) > 50} onClick={addSelectedProduct}><span>{tr(editingCartKey ? 'Enregistrer les modifications' : 'Ajouter au panier', editingCartKey ? 'Save changes' : 'Add to cart')}</span><b>{money(selectedUnitPrice * selectedProductQuantity, currency, language)}</b></button>
        {isPrefillSelection && <button type="button" className="store-text-button prefill-skip" onClick={skipPrefillChoice}>{tr('Ignorer cet article', 'Skip this item')}</button>}
      </section></div>}

      {(cartOpen || checkoutOpen) && <div className="store-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) { setCartOpen(false); setCheckoutOpen(false) } }}><section className="store-sheet store-order-sheet" role="dialog" aria-modal="true" aria-label={tr('Ton panier', 'Your cart')}>
        <button className="sheet-close" onClick={() => { if (!submitting) { setCartOpen(false); setCheckoutOpen(false) } }} aria-label={tr('Fermer', 'Close')} disabled={submitting}>×</button><div className="store-grab" /><h2>{tr(`Ton panier (${totalCount})`, `Your cart (${totalCount})`)}</h2>
        {!cart.length ? <div className="store-empty"><p>{tr('Ton panier est vide.', 'Your cart is empty.')}</p><button className="store-text-button" onClick={() => { setCartOpen(false); setCheckoutOpen(false) }}>{tr('Continuer mes achats', 'Continue shopping')}</button></div> : <>
          <div className="cart-lines">{cart.map((line) => <article className="cart-line" key={line.key}><span className="cart-item-icon" aria-hidden="true">{productEmoji(line.name, line.name)}</span><div className="cart-line-info"><strong>{line.name}</strong><small>{line.variantLabel}{line.modifierNames.length ? ` · ${line.modifierNames.join(', ')}` : ''}</small><b>{money(line.unitPrice * line.quantity, currency, language)}</b><button className="cart-line-edit" type="button" onClick={() => editCartLine(line)}>{tr('Modifier', 'Edit')}</button></div><div className="quantity-picker"><button type="button" onClick={() => updateQuantity(line.key, -1)} aria-label={tr('Retirer un article', 'Remove one item')}>−</button><span>{line.quantity}</span><button type="button" onClick={() => updateQuantity(line.key, 1)} aria-label={tr('Ajouter un article', 'Add one item')}>＋</button></div></article>)}</div>
          <button className="cart-note-toggle" type="button" aria-expanded={orderNoteOpen || Boolean(orderNote)} onClick={() => setOrderNoteOpen((current) => !current)}>{tr('＋ Ajouter une note pour le barista', '＋ Add a note for the barista')}</button>
          {(orderNoteOpen || Boolean(orderNote)) && <label className="cart-order-note"><span className="sr-only">{tr('Note pour la commande (facultatif)', 'Order note (optional)')}</span><textarea maxLength={1000} rows={2} value={orderNote} onChange={(event) => setOrderNote(event.target.value)} placeholder={tr('Une précision pour préparer ta commande…', 'Anything we should know when preparing your order…')} /></label>}
          <form className="store-unified-checkout" onSubmit={handleCheckoutSubmit}>
          <div className="store-step-title">{tr('1 · Qui commande ?', '1 · Who’s ordering?')}</div>
          {!identity.token ? <>
            <div className="store-member-card"><div><strong>{tr('Déjà client ou abonné ?', 'Already a customer or member?')}</strong><small>{tr('Connecte-toi : -10 % pour les abonnés, appliqué tout seul.', 'Sign in: subscribers get 10% off automatically.')}</small></div><button type="button" onClick={() => openAccessModal({ resumeCheckout: true })}>{tr('Se connecter', 'Sign in')}</button></div>
            <label className="store-order-name">{tr('Ou commande sans compte : ton prénom', 'Or order as a guest: your first name')}<input autoComplete="given-name" maxLength={80} aria-invalid={Boolean(checkoutError && !checkoutFirstName.trim())} aria-describedby={checkoutError && !checkoutFirstName.trim() ? 'store-order-name-error' : undefined} value={checkoutFirstName} onChange={(event) => { updateGuestDraft(event.target.value); if (event.target.value.trim()) setCheckoutError('') }} placeholder={tr('Pour t’appeler au comptoir', 'Name for your order')} />{checkoutError && !checkoutFirstName.trim() && <span id="store-order-name-error" className="store-name-error" role="alert">{checkoutError}</span>}</label>
          </> : <div className="store-member-card is-connected"><div><strong>{tr('Compte Ayana connecté', 'Ayana account connected')}</strong><small>{[identity.firstName, identity.lastName].filter(Boolean).join(' ') || identity.email}</small></div><span aria-hidden="true">✓</span></div>}
          {checkoutError && (identity.firstName?.trim() || checkoutFirstName.trim()) && <p className="store-form-error" role="alert">{checkoutError}</p>}
          <div className="store-step-title">{tr('2 · Quand veux-tu payer ?', '2 · When would you like to pay?')}</div>
            {!identity.firstName?.trim() && identity.token && <label className="store-order-name">{tr('Ton prénom', 'Your first name')}<input autoComplete="given-name" maxLength={80} aria-invalid={Boolean(checkoutError && !checkoutFirstName.trim())} aria-describedby={checkoutError && !checkoutFirstName.trim() ? 'store-order-name-error' : undefined} value={checkoutFirstName} onChange={(event) => { setCheckoutFirstName(event.target.value); if (event.target.value.trim()) setCheckoutError('') }} />{checkoutError && !checkoutFirstName.trim() && <span id="store-order-name-error" className="store-name-error" role="alert">{checkoutError}</span>}</label>}
            <div className="store-payment-cards">
              <button type="button" className={`store-payment-card ${paymentMethod === 'online' ? 'is-active' : ''}`} aria-pressed={paymentMethod === 'online'} onClick={() => setPaymentMethod('online')}><span className="store-radio" /><span className="store-payment-copy"><strong>{tr('Maintenant, en ligne', 'Pay now, online')}</strong><small>{tr('Carte, Apple Pay ou Google Pay. Ta boisson part en préparation tout de suite.', 'Card, Apple Pay or Google Pay. Your drink goes straight into preparation.')}</small></span><span className="store-fast-tag">{tr('Le plus rapide', 'Fastest')}</span></button>
              {terminalAvailable && <button type="button" className={`store-payment-card ${paymentMethod === 'terminal' ? 'is-active' : ''}`} aria-pressed={paymentMethod === 'terminal'} onClick={() => setPaymentMethod('terminal')}><span className="store-radio" /><span className="store-payment-copy"><strong>{tr('Au comptoir', 'At the counter')}</strong><small>{tr('Tu règles par carte en récupérant ta commande.', 'Pay by card when you collect your order.')}</small></span></button>}
            </div>
            <div className="cart-total unified-cart-total"><span>{tr('Total', 'Total')}</span><b>{money(total, currency, language)}</b></div>
            <button type="submit" data-payment-method={paymentMethod} className="store-primary unified-pay-button" disabled={submitting}>{submitting ? (paymentMethod === 'terminal' ? tr('Enregistrement de la commande…', 'Saving your order…') : tr('Préparation du paiement…', 'Preparing payment…')) : paymentMethod === 'terminal' ? tr('Commander et payer au comptoir', 'Place order and pay at the counter') : tr(`Payer ${money(total, currency, language)} et commander`, `Pay ${money(total, currency, language)} and place order`)}</button>
          </form>
          <p className="unified-secure-note">{paymentMethod === 'online' ? tr('Paiement sécurisé par Stripe, qui te demandera ton e-mail pour le reçu.', 'Secure payment by Stripe. Stripe will ask for your email receipt.') : tr('Tu régleras par carte au comptoir au moment du retrait.', 'Pay by card at the counter when you collect your order.')}</p>
        </>}
      </section></div>}

      {terminalOrder && <div className="store-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setTerminalOrder(null) }}><section className="store-sheet terminal-payment-sheet" role="dialog" aria-modal="true" aria-label={tr('Paiement sur place', 'Pay at the shop')}>
        <button className="sheet-close" onClick={() => setTerminalOrder(null)} aria-label={tr('Fermer', 'Close')}>×</button>
        <div className="terminal-payment-mark">▣</div>
        <p className="store-eyebrow">{tr('Paiement sur place', 'Pay at the shop')}</p>
        <h2>{tr('Paiement en attente', 'Payment pending')}</h2>
        <p className="sheet-description">{tr('Ta commande est enregistrée. L’équipe va activer le terminal pour le paiement.', 'Your order is saved. The team will activate the terminal for payment.')}</p>
        {terminalOrder.shortCode && <div className="terminal-order-code"><span>{tr('Code de commande', 'Order code')}</span><strong>{terminalOrder.shortCode}</strong></div>}
        <button className="store-primary" onClick={() => setTerminalOrder(null)}>{tr('Compris', 'Got it')}</button>
      </section></div>}

      {renderAccessModal()}
    </main>
  )
}

export function StorefrontPage() { return <StorefrontRoute /> }

function LanguageSelector({ language, onChange }: { language: StorefrontLanguage; onChange: (language: StorefrontLanguage) => void }) {
  return <div className="store-language" role="group" aria-label={language === 'fr' ? 'Langue' : 'Language'}>
    <button type="button" aria-pressed={language === 'fr'} className={language === 'fr' ? 'active' : ''} onClick={() => onChange('fr')}>FR</button>
    <button type="button" aria-pressed={language === 'en'} className={language === 'en' ? 'active' : ''} onClick={() => onChange('en')}>EN</button>
  </div>
}

export function StorefrontApp() {
  return <BrowserRouter><Routes><Route path="/:customerSlug/:locationSlug/success" element={<StorefrontRoute />} /><Route path="/:customerSlug/:locationSlug" element={<StorefrontRoute />} /><Route path="*" element={<main className="ayana-store"><section className="store-empty"><h1>Boutique Ayana</h1><p>Le lien de la boutique est incomplet.</p></section></main>} /></Routes></BrowserRouter>
}
