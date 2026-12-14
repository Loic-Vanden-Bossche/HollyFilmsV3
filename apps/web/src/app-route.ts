import type { LibraryFilter, LibrarySort } from '@hollyfilms/shared/library'

export type AppRoute = {
  filter: LibraryFilter
  search: string
  sort?: LibrarySort
  collection?: string
  genre?: string
  unwatched?: boolean
  uhd?: boolean
  decade?: number
  media?: string
  play?: string
  sync?: string
  time?: number
  source?: string
  audio?: number
  subtitle?: number
  secondarySubtitle?: number
  paused?: boolean
}

export type AppDestination =
  | { kind: 'landing' }
  | { kind: 'login' }
  | { kind: 'library'; route: AppRoute }
  | { kind: 'profile' }
  | { kind: 'requests'; section: 'media' | 'subtitles' }
  | { kind: 'notifications' }
  | { kind: 'admin'; section: 'users' | 'media' | 'subtitles' }
  | { kind: 'unknown' }

const noticeIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

export function parseAppLocation(
  pathname: string,
  search = '',
): AppDestination {
  const path = pathname.replace(/\/+$/, '') || '/'
  const params = new URLSearchParams(search)
  if (path === '/') return { kind: 'landing' }
  if (path === '/login') return { kind: 'login' }
  if (/^\/app(?:\/(favorites|movies|series|collections))?$/.test(path)) {
    return { kind: 'library', route: readAppRoute(search, path) }
  }
  if (path === '/profile') return { kind: 'profile' }
  if (path === '/requests') {
    return {
      kind: 'requests',
      section: params.get('section') === 'subtitles' ? 'subtitles' : 'media',
    }
  }
  if (path === '/notifications') return { kind: 'notifications' }
  if (path === '/admin') {
    const section = params.get('section')
    return {
      kind: 'admin',
      section:
        section === 'media' || section === 'subtitles' ? section : 'users',
    }
  }
  if (path === '/admin/requests') {
    return {
      kind: 'admin',
      section: params.get('section') === 'subtitles' ? 'subtitles' : 'media',
    }
  }
  return { kind: 'unknown' }
}

export function isPrivateDestination(destination: AppDestination): boolean {
  return (
    destination.kind === 'library' ||
    destination.kind === 'profile' ||
    destination.kind === 'requests' ||
    destination.kind === 'notifications' ||
    destination.kind === 'admin'
  )
}

export function readNoticeParam(search: string): string | undefined {
  const value = new URLSearchParams(search).get('notice')
  return value && noticeIdPattern.test(value) ? value : undefined
}

const id = (value: string | null) =>
  value && /^[\w-]{1,128}$/.test(value) ? value : undefined
function number(value: string | null, min = 0) {
  if (!value?.trim()) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= min && parsed <= 31_536_000
    ? parsed
    : undefined
}

function decadeValue(value: string | null) {
  if (!value?.trim()) return undefined
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1880 && parsed <= 2100
    ? parsed
    : undefined
}

export function readAppRoute(search: string, pathname = '/app'): AppRoute {
  const params = new URLSearchParams(search)
  const filter =
    /^\/app\/(favorites|movies|series|collections)\/?$/.exec(pathname)?.[1] ??
    params.get('view')
  const sort = params.get('sort')
  const play = id(params.get('play'))
  const sync = play ? id(params.get('sync')) : undefined
  const genre = params.get('genre')?.trim() || undefined
  const unwatched = params.get('unwatched') === '1' ? true : undefined
  const uhd = params.get('uhd') === '1' ? true : undefined
  const decade = decadeValue(params.get('decade'))
  return {
    filter:
      filter === 'movies' ||
      filter === 'series' ||
      filter === 'favorites' ||
      filter === 'collections'
        ? filter
        : 'all',
    sort:
      sort === 'title' || sort === 'rating' || sort === 'year'
        ? sort
        : undefined,
    collection:
      filter === 'collections' ? id(params.get('collection')) : undefined,
    ...(genre ? { genre } : {}),
    ...(unwatched ? { unwatched } : {}),
    ...(uhd ? { uhd } : {}),
    ...(decade != null ? { decade } : {}),
    search: params.get('q') ?? '',
    media: id(params.get('media')),
    play,
    ...(sync ? { sync } : {}),
    time: play ? number(params.get('t')) : undefined,
    source: play ? id(params.get('source')) : undefined,
    audio: play ? number(params.get('audio')) : undefined,
    subtitle: play ? number(params.get('sub'), -1) : undefined,
    secondarySubtitle: play ? number(params.get('sub2'), -1) : undefined,
    paused: play ? params.get('paused') === '1' : undefined,
  }
}

export function appRouteUrl(href: string, patch: Partial<AppRoute>) {
  const url = new URL(href)
  const route = { ...readAppRoute(url.search, url.pathname), ...patch }
  const appPath = /^\/app(?:\/(favorites|movies|series|collections))?\/?$/.test(
    url.pathname,
  )
  if (appPath)
    url.pathname = route.filter === 'all' ? '/app' : `/app/${route.filter}`
  if (
    (route.filter !== 'all' ||
      route.search.trim() ||
      route.genre ||
      route.unwatched ||
      route.uhd ||
      route.decade != null) &&
    url.hash.startsWith('#home-shelf-')
  )
    url.hash = ''
  const values = {
    view: appPath || route.filter === 'all' ? undefined : route.filter,
    sort: route.sort === 'recent' ? undefined : route.sort,
    collection: route.filter === 'collections' ? route.collection : undefined,
    genre: route.genre || undefined,
    unwatched: route.unwatched ? 1 : undefined,
    uhd: route.uhd ? 1 : undefined,
    decade: route.decade != null ? route.decade : undefined,
    q: route.search || undefined,
    media: route.media,
    play: route.play,
    sync: route.play ? route.sync : undefined,
    t: route.play ? route.time : undefined,
    source: route.play ? route.source : undefined,
    audio: route.play ? route.audio : undefined,
    sub: route.play ? route.subtitle : undefined,
    sub2: route.play ? route.secondarySubtitle : undefined,
    paused: route.play && route.paused ? 1 : undefined,
  }
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) url.searchParams.delete(key)
    else url.searchParams.set(key, String(value))
  }
  return url.pathname + url.search + url.hash
}
