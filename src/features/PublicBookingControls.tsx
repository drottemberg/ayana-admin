import type { ReactNode } from 'react'
import './public-header.css'

type PublicHeaderProps = LanguageProps & {
  title: string
  location?: string
  partner?: { name: string; logoIconUrl?: string | null }
  onHome?: () => void
  onBack?: () => void
  onLogin: () => void
  onLogout?: () => void
  balance?: ReactNode
  children?: ReactNode
}

export function PublicHeader({
  title, location, partner, language, onChange, onHome, onBack, onLogin, onLogout, balance, children,
}: PublicHeaderProps) {
  const french = language === 'fr'
  const accountLabel = onLogout
    ? (french ? 'Se déconnecter' : 'Sign out')
    : (french ? 'Se connecter' : 'Sign in')
  const icon = partner?.logoIconUrl && <img src={partner.logoIconUrl} alt={partner.name} />
  return (
    <header className="public-app-header">
      {onBack && <button type="button" onClick={onBack} aria-label={french ? 'Retour' : 'Back'}>←</button>}
      {icon && onHome ? <button type="button" onClick={onHome} aria-label={french ? 'Accueil' : 'Home'}>{icon}</button> : icon}
      <div className="public-app-heading">
        {location && <span>{location}</span>}
        <h1>{title}</h1>
      </div>
      {balance}
      <button type="button" className="public-account" onClick={onLogout ?? onLogin} aria-label={accountLabel} title={accountLabel}>
        {onLogout ? '↪' : <AccountIcon />}
      </button>
      <LanguageSelector language={language} onChange={onChange} />
      {children}
    </header>
  )
}

export function AccountIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg>
}

type LanguageProps = {
  language: 'fr' | 'en'
  onChange: (language: 'fr' | 'en') => void
}

export function LanguageSelector({ language, onChange }: LanguageProps) {
  return <label className="booking-locale">
        <select aria-label={language === 'fr' ? 'Langue' : 'Language'} value={language} onChange={(event) => onChange(event.target.value === 'fr' ? 'fr' : 'en')}>
          <option value="fr" lang="fr">FR</option>
          <option value="en" lang="en">EN</option>
        </select>
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m3 6 5 5 5-5" /></svg>
      </label>
}
