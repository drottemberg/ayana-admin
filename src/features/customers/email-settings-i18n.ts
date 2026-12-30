import { createInstance } from 'i18next'

const resources = {
  en: { translation: {
    'Email sending': 'Email sending',
    'Sender name': 'Sender name',
    'Reply email': 'Reply email',
    'Edit email settings': 'Edit email settings',
    'Edit': 'Edit',
    'Save changes': 'Save changes',
    'Cancel': 'Cancel',
    'Load failed': 'Could not load email settings.',
    'Save failed': 'Could not save email settings.',
    'Saved': 'Email settings saved.',
    'Invalid name': 'Enter a name without line breaks or angle brackets.',
    'Invalid email': 'Enter a single valid email address.',
    'Defaults': 'Clear a field to restore its default. Support replies keep their ticket tracking address.',
    'No override': 'Default',
    'Loading': 'Loading email settings…',
  } },
  fr: { translation: {
    'Email sending': 'Envoi des e-mails',
    'Sender name': 'Nom de l’expéditeur',
    'Reply email': 'Adresse de réponse',
    'Edit email settings': 'Modifier les paramètres d’envoi',
    'Edit': 'Modifier',
    'Save changes': 'Enregistrer',
    'Cancel': 'Annuler',
    'Load failed': 'Chargement des paramètres d’envoi impossible.',
    'Save failed': 'Enregistrement des paramètres d’envoi impossible.',
    'Saved': 'Paramètres d’envoi enregistrés.',
    'Invalid name': 'Saisissez un nom sans saut de ligne ni chevrons.',
    'Invalid email': 'Saisissez une seule adresse e-mail valide.',
    'Defaults': 'Videz un champ pour rétablir sa valeur par défaut. Les réponses au support conservent leur adresse de suivi du ticket.',
    'No override': 'Par défaut',
    'Loading': 'Chargement des paramètres d’envoi…',
  } },
}

const settings = createInstance()
void settings.init({
  lng: navigator.language,
  fallbackLng: 'en',
  resources,
  keySeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
})

export const emailSettingsText = settings.getFixedT(null, 'translation')
