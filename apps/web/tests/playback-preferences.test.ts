import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classicSubtitle,
  readPlaybackPreferences,
  savePlaybackPreferences,
} from '../src/playback/preferences.ts'
import { subtitlePreference } from '../src/playback/subtitle-tracks.ts'

test('track choices and independent styles survive unrelated writes and stay scoped to the viewer', (t) => {
  const storage = new Map<string, string>()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const user = 'viewer'
  const key = 'hollyfilms.playback.' + user
  storage.set(
    key,
    JSON.stringify({ subtitleColor: '#FFE066', subtitleScale: 1.2 }),
  )
  const secondary = { color: '#ffe066', scale: 1.2, customized: true }
  const primary = { color: '#72f1ad', scale: 0.9, customized: true }
  const tracks = subtitlePreference(
    'movie',
    { Index: 4, Language: 'fra', Path: '/private/subtitles.srt' },
    { Index: 7, Language: 'eng', DeliveryUrl: '/private/session' },
  )
  savePlaybackPreferences(user, { subtitleStyles: { primary } })
  savePlaybackPreferences(user, { subtitleTracks: tracks })
  savePlaybackPreferences(user, { volume: 0.42 })
  const preferences = readPlaybackPreferences(user)
  assert.deepEqual(preferences.subtitleStyles, { primary, secondary })
  assert.deepEqual(
    preferences.subtitleTracks,
    JSON.parse(JSON.stringify(tracks)),
  )
  assert.doesNotMatch(storage.get(key)!, /private/)
  assert.equal(readPlaybackPreferences('other').subtitleTracks, undefined)
  assert.deepEqual(
    readPlaybackPreferences('other').subtitleStyles.primary,
    classicSubtitle,
  )
  savePlaybackPreferences(user, {
    subtitleTracks: 'off',
    subtitleStyles: { secondary: classicSubtitle },
  })
  assert.equal(readPlaybackPreferences(user).subtitleTracks, 'off')
  assert.deepEqual(readPlaybackPreferences(user).subtitleStyles, {
    primary,
    secondary: classicSubtitle,
  })
  assert.equal(readPlaybackPreferences(user).volume, 0.42)
  storage.set(key, '{')
  assert.equal(readPlaybackPreferences(user).subtitleTracks, undefined)
})
