import type { Locale, Translate } from './i18n/messages.ts'

/** Format library durations, which the SDK exposes in minutes. */
export function formatDuration(
  minutes: number | undefined,
  t: Translate,
  locale?: Locale,
): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return ''
  const total = Math.round(minutes)
  const hours = Math.floor(total / 60)
  const rest = total % 60
  const padMinutes = locale
    ? locale === 'fr'
    : t('{hours} h {minutes}', { hours: 1, minutes: '02' }) === '1 h 02'
  return hours
    ? rest
      ? t('{hours} h {minutes}', {
          hours,
          minutes: padMinutes ? String(rest).padStart(2, '0') : rest,
        })
      : t('{hours} h', { hours })
    : t('{minutes} min', { minutes: total })
}
