import { createInstance } from 'i18next'
import en from './locales/en.json'
import fr from './locales/fr.json'

const tickets = createInstance()
void tickets.init({
  lng: navigator.language,
  fallbackLng: 'en',
  resources: { en: { translation: en }, fr: { translation: fr } },
  keySeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
})

export const t = tickets.getFixedT(null, 'translation')
