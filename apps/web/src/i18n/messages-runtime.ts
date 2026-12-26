import type en from './en.ts'

export type Message = keyof typeof en
export type Locale = 'fr' | 'en' | 'zh-Hans'
export type LanguagePreference = Locale | 'auto'
export type MessageValues = Record<string, string | number>
export type Translate = (message: Message, values?: MessageValues) => string

const dictionaries: Partial<Record<'en' | 'zh-Hans', Record<Message, string>>> =
  {}
const pendingLoads = new Map<'en' | 'zh-Hans', Promise<void>>()

export function registerLocaleDictionaries(
  enDict: Record<Message, string>,
  zhDict: Record<Message, string>,
) {
  dictionaries.en = enDict
  dictionaries['zh-Hans'] = zhDict
}

export function hasLocaleDictionary(locale: Locale): boolean {
  return locale === 'fr' || Boolean(dictionaries[locale])
}

export function loadLocaleDictionary(locale: Locale): Promise<void> {
  if (locale === 'fr' || dictionaries[locale]) return Promise.resolve()
  const existing = pendingLoads.get(locale)
  if (existing) return existing
  const promise = (
    locale === 'en'
      ? import('./en.ts').then((module) => {
          dictionaries.en = module.default
        })
      : import('./zh-Hans.ts').then((module) => {
          dictionaries['zh-Hans'] = module.default
        })
  ).finally(() => {
    pendingLoads.delete(locale)
  })
  pendingLoads.set(locale, promise)
  return promise
}

export function isLanguagePreference(
  value: unknown,
): value is LanguagePreference {
  return (
    value === 'auto' || value === 'fr' || value === 'en' || value === 'zh-Hans'
  )
}

export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0]
    if (base === 'zh') return 'zh-Hans'
    if (base === 'fr' || base === 'en') return base
  }
  return 'en'
}

export function translate(
  locale: Locale,
  message: Message,
  values?: MessageValues,
): string {
  const text =
    locale === 'fr' ? message : (dictionaries[locale]?.[message] ?? message)
  return values
    ? text.replace(/\{(\w+)\}/g, (token, key: string) => {
        const value = values[key]
        return typeof value === 'number'
          ? value.toLocaleString(locale)
          : (value ?? token)
      })
    : text
}

export function localizeText(t: Translate, value: string, fallback?: Message) {
  if (isMessage(value)) return t(value)
  return fallback ? t(fallback) : value
}

export function isMessage(message: string): message is Message {
  return Boolean(
    (dictionaries.en && Object.hasOwn(dictionaries.en, message)) ||
    (dictionaries['zh-Hans'] &&
      Object.hasOwn(dictionaries['zh-Hans'], message)),
  )
}

const pluralRules = new Map<Locale, Intl.PluralRules>()
const decimalFormatters = new Map<string, Intl.NumberFormat>()
const percentFormatters = new Map<Locale, Intl.NumberFormat>()
const numberFormatters = new Map<Locale, Intl.NumberFormat>()

export function pluralCategory(locale: Locale, count: number): 'one' | 'other' {
  let rules = pluralRules.get(locale)
  if (!rules) {
    rules = new Intl.PluralRules(locale)
    pluralRules.set(locale, rules)
  }
  return rules.select(Math.abs(count)) === 'one' ? 'one' : 'other'
}

export function formatDecimal(
  locale: Locale,
  value: number,
  digits = 1,
): string {
  const key = `${locale}:${digits}`
  let formatter = decimalFormatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    decimalFormatters.set(key, formatter)
  }
  return formatter.format(value)
}

export function formatPercent(locale: Locale, fraction: number): string {
  let formatter = percentFormatters.get(locale)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 0,
    })
    percentFormatters.set(locale, formatter)
  }
  return formatter.format(fraction)
}

export function formatNumber(locale: Locale, value: number): string {
  let formatter = numberFormatters.get(locale)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale)
    numberFormatters.set(locale, formatter)
  }
  return formatter.format(value)
}
