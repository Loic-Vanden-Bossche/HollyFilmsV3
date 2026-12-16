import type { MediaLocalization } from '@hollyfilms/shared/media-details'

export const mediaLocales = {
  fr: { language: 'fr', regions: ['FR'] },
  en: { language: 'en', regions: ['US', 'GB', 'CA', 'AU'] },
  'zh-Hans': { language: 'zh', regions: ['CN', 'SG'] },
} as const

export type MediaLocale = keyof typeof mediaLocales

type TmdbImage = {
  iso_639_1?: string | null
  iso_3166_1?: string | null
  file_path?: string
}
type Translation = {
  iso_639_1?: string
  iso_3166_1?: string
  data?: { title?: string; name?: string; overview?: string }
}
export type TmdbLocalizedDetails = {
  title?: string
  name?: string
  overview?: string
  original_title?: string
  original_name?: string
  translations?: { translations?: Translation[] }
  images?: {
    posters?: TmdbImage[]
    backdrops?: TmdbImage[]
    logos?: TmdbImage[]
  }
}

export function localizeTmdb(data: TmdbLocalizedDetails, locale: MediaLocale) {
  const { language, regions } = mediaLocales[locale]
  const entries = data.translations?.translations ?? []
  const translations = regions.flatMap((region) =>
    entries
      .filter(
        (entry) => entry.iso_639_1 === language && entry.iso_3166_1 === region,
      )
      .flatMap((entry) => entry.data ?? []),
  )
  const image = (
    list: TmdbImage[] | undefined,
    lang: string | null,
    size: string,
    region?: string,
  ) => {
    const path = list?.find(
      (entry) =>
        entry.iso_639_1 === lang &&
        (!region || entry.iso_3166_1 === region) &&
        /^\/[\w.-]+\.(?:jpg|png|webp)$/i.test(entry.file_path ?? ''),
    )?.file_path
    return path ? `https://image.tmdb.org/t/p/${size}${path}` : undefined
  }
  const translatedTitle = translations
    .map((entry) => entry.title?.trim() || entry.name?.trim())
    .find(Boolean)
  const translatedOverview = translations
    .map((entry) => entry.overview?.trim())
    .find(Boolean)
  const originalTitle =
    data.original_title?.trim() || data.original_name?.trim()
  const imageRegion = locale === 'fr' ? regions[0] : undefined
  // TMDB can leave a translated title blank when it matches the original.
  const fallbackTitle =
    locale === 'en'
      ? data.title?.trim() || data.name?.trim() || originalTitle
      : locale === 'fr' && translations.length
        ? originalTitle
        : undefined
  const overview =
    translatedOverview || (locale === 'en' ? data.overview?.trim() : undefined)
  const localization: MediaLocalization = {
    title: translatedTitle || fallbackTitle,
    overview,
    poster: image(data.images?.posters, language, 'w500', imageRegion),
    thumb: image(data.images?.backdrops, language, 'w780', imageRegion),
    logo: image(data.images?.logos, language, 'w500', imageRegion),
  }
  const backdrop = image(data.images?.backdrops, null, 'w1280')
  if (
    !Object.values(localization).some(Boolean) &&
    (locale === 'fr' || !backdrop)
  )
    return undefined
  return { ...localization, backdrop }
}
