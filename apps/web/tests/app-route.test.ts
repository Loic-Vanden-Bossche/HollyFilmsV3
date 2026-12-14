import assert from 'node:assert/strict'
import test from 'node:test'
import {
  appRouteUrl,
  isPrivateDestination,
  parseAppLocation,
  readAppRoute,
  readNoticeParam,
} from '../src/app-route.ts'

test('route round-trips the catalogue, modal and player without session data', () => {
  const route = {
    filter: 'movies' as const,
    search: 'Le château & la mer',
    sort: 'rating' as const,
    collection: undefined,
    media: 'movie-123',
    play: 'episode-456',
    time: 3723,
    source: 'version-2',
    audio: 2,
    subtitle: -1,
    secondarySubtitle: 4,
    paused: true,
  }
  const url = appRouteUrl('https://hollyfilms.chbrx.com/app', route)
  assert.deepEqual(
    readAppRoute(
      new URL(url, 'https://example.com').search,
      new URL(url, 'https://example.com').pathname,
    ),
    route,
  )
  assert(!url.includes('token'))
})

test('closing the player keeps its originating modal and clears playback options', () => {
  const url = appRouteUrl(
    'https://example.com/app?view=series&media=show&play=episode&t=80&source=v2&audio=1&sub=-1&sub2=4&paused=1',
    { play: undefined },
  )
  assert.equal(url, '/app/series?media=show')
})

test('all five destinations restore from their URL and legacy links still work', () => {
  for (const filter of [
    'all',
    'favorites',
    'movies',
    'series',
    'collections',
  ] as const) {
    const path = filter === 'all' ? '/app' : `/app/${filter}`
    assert.equal(appRouteUrl('https://example.com/app', { filter }), path)
    assert.equal(readAppRoute('', path).filter, filter)
    assert.equal(readAppRoute(`?view=${filter}`).filter, filter)
  }
  assert.equal(readAppRoute('?view=movies', '/app/series').filter, 'series')
})

test('collection contents, sort, modal and playback remain restorable together', () => {
  const url = appRouteUrl('https://example.com/app/collections', {
    collection: 'saga-12',
    sort: 'title',
    media: 'movie-4',
    play: 'movie-4',
    time: 74,
  })
  const parsed = new URL(url, 'https://example.com')
  const route = readAppRoute(parsed.search, parsed.pathname)
  assert.equal(route.collection, 'saga-12')
  assert.equal(route.sort, 'title')
  assert.equal(route.time, 74)
  assert.equal(
    appRouteUrl(parsed.href, {
      filter: 'movies',
      play: undefined,
      media: undefined,
      sort: undefined,
    }),
    '/app/movies',
  )
  assert.equal(
    readAppRoute('?collection=../../admin&sort=invalid', '/app/collections')
      .collection,
    undefined,
  )
  assert.equal(readAppRoute('?sort=invalid').sort, undefined)
})

test('invalid URL values cannot become media paths or invalid seek positions', () => {
  const route = readAppRoute(
    '?view=invalid&media=../../admin&play=movie&t=Infinity&audio=-5&sub=-2&sub2=-2',
  )
  assert.equal(route.filter, 'all')
  assert.equal(route.media, undefined)
  assert.equal(route.time, undefined)
  assert.equal(route.audio, undefined)
  assert.equal(route.subtitle, undefined)
  assert.equal(route.secondarySubtitle, undefined)
  assert.equal(readAppRoute('?t=22&source=v1&paused=1').time, undefined)
  assert.equal(readAppRoute('?play=movie&t=0').time, 0)
})

test('route updates preserve unrelated query parameters and anchors', () => {
  assert.equal(
    appRouteUrl('https://example.com/app?other=value#home-main', {
      search: 'Signal',
    }),
    '/app?other=value&q=Signal#home-main',
  )
  assert.equal(
    appRouteUrl('https://example.com/app?q=Signal', { search: '' }),
    '/app',
  )
})

test('a shelf link survives opening its film and clears when leaving the homepage', () => {
  const shelf = 'https://example.com/app#home-shelf-adventure'
  assert.equal(
    appRouteUrl(shelf, { media: 'film' }),
    '/app?media=film#home-shelf-adventure',
  )
  assert.equal(appRouteUrl(shelf, { filter: 'movies' }), '/app/movies')
  assert.equal(appRouteUrl(shelf, { search: 'Signal' }), '/app?q=Signal')
})

test('parseAppLocation classifies all top-level SPA routes, sections and unknown paths', () => {
  assert.deepEqual(parseAppLocation('/', ''), { kind: 'landing' })
  assert.deepEqual(parseAppLocation('/login', ''), { kind: 'login' })
  assert.deepEqual(parseAppLocation('/login/', ''), { kind: 'login' })
  assert.deepEqual(parseAppLocation('/profile/', ''), { kind: 'profile' })
  assert.deepEqual(parseAppLocation('/notifications', ''), {
    kind: 'notifications',
  })
  assert.deepEqual(parseAppLocation('/requests', ''), {
    kind: 'requests',
    section: 'media',
  })
  assert.deepEqual(parseAppLocation('/requests/', '?section=subtitles'), {
    kind: 'requests',
    section: 'subtitles',
  })
  assert.deepEqual(parseAppLocation('/admin', ''), {
    kind: 'admin',
    section: 'users',
  })
  assert.deepEqual(parseAppLocation('/admin/', '?section=media'), {
    kind: 'admin',
    section: 'media',
  })
  assert.deepEqual(parseAppLocation('/admin', '?section=subtitles'), {
    kind: 'admin',
    section: 'subtitles',
  })
  assert.deepEqual(parseAppLocation('/admin/requests', ''), {
    kind: 'admin',
    section: 'media',
  })
  assert.deepEqual(parseAppLocation('/admin/requests/', '?section=subtitles'), {
    kind: 'admin',
    section: 'subtitles',
  })
  const movies = parseAppLocation('/app/movies/', '?sort=title')
  assert.equal(movies.kind, 'library')
  if (movies.kind === 'library') {
    assert.equal(movies.route.filter, 'movies')
    assert.equal(movies.route.sort, 'title')
  }
  assert.deepEqual(parseAppLocation('/unknown/route', ''), { kind: 'unknown' })
  assert.equal(isPrivateDestination(parseAppLocation('/', '')), false)
  assert.equal(isPrivateDestination(parseAppLocation('/login', '')), false)
  assert.equal(isPrivateDestination(parseAppLocation('/unknown', '')), false)
  assert.equal(isPrivateDestination(parseAppLocation('/app', '')), true)
  assert.equal(isPrivateDestination(parseAppLocation('/profile', '')), true)
  assert.equal(isPrivateDestination(parseAppLocation('/requests', '')), true)
  assert.equal(
    isPrivateDestination(parseAppLocation('/notifications', '')),
    true,
  )
  assert.equal(isPrivateDestination(parseAppLocation('/admin', '')), true)
  assert.equal(
    readNoticeParam('?notice=12345678-1234-1234-1234-123456789abc'),
    '12345678-1234-1234-1234-123456789abc',
  )
  assert.equal(readNoticeParam('?notice=invalid'), undefined)
})

test('library discovery filters round-trip in the URL and clear when reset', () => {
  const url = appRouteUrl('https://example.com/app/movies', {
    genre: 'Thriller',
    unwatched: true,
    uhd: true,
    decade: 1990,
  })
  assert.equal(url, '/app/movies?genre=Thriller&unwatched=1&uhd=1&decade=1990')
  const parsed = readAppRoute(
    new URL(url, 'https://example.com').search,
    '/app/movies',
  )
  assert.equal(parsed.genre, 'Thriller')
  assert.equal(parsed.unwatched, true)
  assert.equal(parsed.uhd, true)
  assert.equal(parsed.decade, 1990)
  assert.equal(
    appRouteUrl('https://example.com' + url, {
      genre: undefined,
      unwatched: undefined,
      uhd: undefined,
      decade: undefined,
    }),
    '/app/movies',
  )
})

test('SyncPlay invite group parameter round-trips with play and clears on player close', () => {
  const url = appRouteUrl('https://example.com/app', {
    play: 'movie-9',
    sync: 'group-42',
    time: 12,
  })
  assert.equal(url, '/app?play=movie-9&sync=group-42&t=12')
  const parsed = readAppRoute(
    new URL(url, 'https://example.com').search,
    '/app',
  )
  assert.equal(parsed.play, 'movie-9')
  assert.equal(parsed.sync, 'group-42')
  assert.equal(
    appRouteUrl('https://example.com' + url, { play: undefined }),
    '/app',
  )
})
