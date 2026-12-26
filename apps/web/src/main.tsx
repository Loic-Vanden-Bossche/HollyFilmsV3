import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { completeGoogleRedirect } from './account-api.ts'
import {
  I18nProvider,
  readLanguagePreference,
  resolveBrowserLocale,
} from './i18n/I18nProvider.tsx'
import { loadLocaleDictionary } from './i18n/messages-runtime.ts'
import { initializePwa } from './pwa/runtime.ts'

initializePwa()
const googleReturn = completeGoogleRedirect()
const preference = readLanguagePreference()
const initialLocale =
  preference === 'auto' ? resolveBrowserLocale() : preference

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nProvider>
        <App googleReturn={googleReturn} />
      </I18nProvider>
    </StrictMode>,
  )
}

if (initialLocale === 'fr') mount()
else void loadLocaleDictionary(initialLocale).then(mount, mount)
