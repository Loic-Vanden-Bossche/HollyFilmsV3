import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { syncPwaLanguage } from '../pwa/runtime.ts'
import {
  detectLocale,
  hasLocaleDictionary,
  isLanguagePreference,
  loadLocaleDictionary,
  translate,
  type LanguagePreference,
  type Locale,
  type Translate,
} from './messages-runtime.ts'

const storageKey = 'hollyfilms.language'
const description =
  'HollyFilms. Consultez le catalogue de films et séries de notre bibliothèque et créez votre compte. Accès après approbation.'

// oxlint-disable-next-line react/only-export-components
export function readLanguagePreference(): LanguagePreference {
  try {
    const stored = localStorage.getItem(storageKey)
    if (isLanguagePreference(stored)) return stored
  } catch {
    // Some browsers block persistent storage.
  }
  return 'auto'
}

// oxlint-disable-next-line react/only-export-components
export function resolveBrowserLocale(): Locale {
  return detectLocale(
    navigator.languages.length ? navigator.languages : [navigator.language],
  )
}

function readPreference() {
  return readLanguagePreference()
}

function browserLocale() {
  return resolveBrowserLocale()
}

type I18n = {
  locale: Locale
  preference: LanguagePreference
  setPreference: (preference: LanguagePreference) => void
  t: Translate
}

const Context = createContext<I18n>({
  locale: 'fr',
  preference: 'auto',
  setPreference: () => {},
  t: (message, values) => translate('fr', message, values),
})

export function I18nProvider({
  children,
  initialPreference,
}: {
  children: ReactNode
  /** Storybook can isolate its language from the browser's saved preference. */
  initialPreference?: LanguagePreference
}) {
  const [preference, setPreference] = useState(
    () => initialPreference ?? readPreference(),
  )
  const [detected, setDetected] = useState(browserLocale)
  const locale = preference === 'auto' ? detected : preference
  useEffect(() => {
    const update = () => {
      const next = browserLocale()
      if (hasLocaleDictionary(next)) setDetected(next)
      else void loadLocaleDictionary(next).then(() => setDetected(next))
    }
    window.addEventListener('languagechange', update)
    return () => window.removeEventListener('languagechange', update)
  }, [])
  useEffect(() => {
    if (initialPreference !== undefined) return
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return
      const next = readPreference()
      const target = next === 'auto' ? browserLocale() : next
      if (hasLocaleDictionary(target)) setPreference(next)
      else void loadLocaleDictionary(target).then(() => setPreference(next))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [initialPreference])
  const value = useMemo<I18n>(
    () => ({
      locale,
      preference,
      t: (message, values) => translate(locale, message, values),
      setPreference: (next) => {
        const target = next === 'auto' ? browserLocale() : next
        const commit = () => {
          setPreference(next)
          if (initialPreference !== undefined) return
          try {
            localStorage.setItem(storageKey, next)
          } catch {
            // The preference still applies in the current tab.
          }
        }
        if (hasLocaleDictionary(target)) commit()
        else void loadLocaleDictionary(target).then(commit)
      },
    }),
    [locale, preference, initialPreference],
  )
  useEffect(() => {
    if (initialPreference !== undefined) return
    void syncPwaLanguage(preference)
  }, [preference, initialPreference])
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', translate(locale, description))
    document
      .querySelector('link[rel="manifest"]')
      ?.setAttribute(
        'href',
        locale === 'en'
          ? '/manifest.en.webmanifest'
          : locale === 'zh-Hans'
            ? '/manifest.zh-Hans.webmanifest'
            : '/manifest.webmanifest',
      )
  }, [locale])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useI18n() {
  return useContext(Context)
}
