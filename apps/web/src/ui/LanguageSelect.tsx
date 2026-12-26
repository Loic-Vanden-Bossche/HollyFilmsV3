import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Languages } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { isLanguagePreference } from '../i18n/messages-runtime.ts'
import './select-trigger.css'

const mobileQuery = '(hover: none), (pointer: coarse)'
function subscribeMobile(callback: () => void) {
  const query = window.matchMedia(mobileQuery)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
const getMobile = () => window.matchMedia(mobileQuery).matches
const getServerMobile = () => false

const LazySelect = lazy(() =>
  import('./Select.tsx').then((module) => ({ default: module.Select })),
)

export function LanguageSelect({ compact = false }: { compact?: boolean }) {
  const { t, preference, setPreference } = useI18n()
  const mobile = useSyncExternalStore(
    subscribeMobile,
    getMobile,
    getServerMobile,
  )
  const [activated, setActivated] = useState(false)
  const label = t('Langue de l’interface')
  const options = [
    { value: 'auto', label: t('Langue du navigateur') },
    { value: 'en', label: 'English' },
    { value: 'zh-Hans', label: '简体中文' },
    { value: 'fr', label: 'Français' },
  ] as const
  const selectedLabel =
    options.find((option) => option.value === preference)?.label ??
    options[0].label

  const control = mobile ? (
    <span className="holly-select-native">
      <span className="holly-select-native-control">
        <select
          aria-label={label}
          value={preference}
          onChange={(event) => {
            if (isLanguagePreference(event.target.value))
              setPreference(event.target.value)
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </span>
  ) : !activated ? (
    <button
      type="button"
      role="combobox"
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={false}
      className="holly-select-trigger"
      onClick={() => setActivated(true)}
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' ||
          event.key === ' ' ||
          event.key === 'ArrowDown' ||
          event.key === 'ArrowUp'
        ) {
          event.preventDefault()
          setActivated(true)
        }
      }}
    >
      <span className="holly-select-value">{selectedLabel}</span>
      <span className="holly-select-chevron" aria-hidden="true">
        <ChevronDown size={15} />
      </span>
    </button>
  ) : (
    <Suspense
      fallback={
        <button
          type="button"
          role="combobox"
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={false}
          className="holly-select-trigger"
        >
          <span className="holly-select-value">{selectedLabel}</span>
          <span className="holly-select-chevron" aria-hidden="true">
            <ChevronDown size={15} />
          </span>
        </button>
      }
    >
      <LazySelect
        defaultOpen
        aria-label={label}
        value={preference}
        onValueChange={(value) => {
          if (isLanguagePreference(value)) setPreference(value)
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </LazySelect>
    </Suspense>
  )

  if (compact) {
    return (
      <div className="language-select language-select--compact flex min-w-0 items-center gap-2">
        <Languages size={17} className="shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">{control}</div>
      </div>
    )
  }

  return (
    <div className="language-select flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
        <Languages size={17} className="shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <div className="w-full min-w-0 sm:w-[240px]">{control}</div>
    </div>
  )
}
