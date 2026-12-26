import assert from 'node:assert/strict'
import test from 'node:test'
import {
  refreshedAudioIndex,
  refreshSubtitleSource,
  remapSubtitleIndex,
  restoreSubtitles,
  subtitlePreference,
} from '../src/playback/subtitle-tracks.ts'
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client/index.js'

const french = {
  Type: 'Subtitle',
  Index: 2,
  Language: 'fra',
  Codec: 'srt',
} as const
const chinese = { Type: 'Subtitle', Index: 3, Language: 'zho' } as const

test('a bilingual choice follows language and track variants across titles, not stream numbers', () => {
  const saved = subtitlePreference('movie', french, chinese)
  const episode = {
    Id: 'episode',
    MediaStreams: [
      { ...french, Language: 'eng' },
      { ...french, Index: 3, IsForced: true },
      { ...french, Index: 4, IsHearingImpaired: true },
      { ...french, Language: 'fre', Index: 5, Codec: 'ass' },
      { ...chinese, Language: 'zh', Index: 7 },
    ],
  }
  assert.deepEqual(restoreSubtitles(episode, saved), {
    primary: 5,
    secondary: 7,
  })
  assert.deepEqual(
    restoreSubtitles({ Id: 'other', MediaStreams: [french] }, saved),
    { primary: 2, secondary: -1 },
  )
  assert.equal(
    restoreSubtitles({ Id: 'other', MediaStreams: [chinese] }, saved),
    undefined,
  )
  assert.deepEqual(restoreSubtitles(episode, 'off'), {
    primary: -1,
    secondary: -1,
  })
  assert.equal(restoreSubtitles(episode, undefined), undefined)
})

test('unlabelled subtitles stay on their original source and the second slot never duplicates the first', () => {
  const unknown = { ...french, Language: 'und' }
  const saved = subtitlePreference('movie', unknown, unknown)
  const source = { Id: 'movie', MediaStreams: [unknown] }
  assert.deepEqual(restoreSubtitles(source, saved), {
    primary: 2,
    secondary: -1,
  })
  assert.equal(restoreSubtitles({ ...source, Id: 'episode' }, saved), undefined)
})

test('refreshing subtitle metadata preserves the active media source and remaps both selected languages', () => {
  const previous: MediaSourceInfo = {
    Id: 'source',
    DirectStreamUrl: '/video.mp4',
    DefaultSubtitleStreamIndex: 2,
    MediaStreams: [
      { Type: 'Video', Index: 0, Codec: 'h264' },
      { Type: 'Audio', Index: 1, Codec: 'aac' },
      {
        Type: 'Subtitle',
        Index: 2,
        Language: 'fra',
        Codec: 'subrip',
        IsExternal: true,
        Path: '/movie.fr.srt',
        DeliveryMethod: 'External',
      },
      {
        Type: 'Subtitle',
        Index: 3,
        Language: 'zho',
        Codec: 'ass',
        IsExternal: true,
        Path: '/movie.zh.ass',
      },
    ],
  }
  const fresh: MediaSourceInfo = {
    Id: 'source',
    DirectStreamUrl: '/different-do-not-replace.mp4',
    MediaStreams: [
      {
        Type: 'Subtitle',
        Index: 4,
        Language: 'fra',
        Codec: 'subrip',
        IsExternal: true,
        Path: '/movie.fr.srt',
      },
      {
        Type: 'Subtitle',
        Index: 5,
        Language: 'zho',
        Codec: 'ass',
        IsExternal: true,
        Path: '/movie.zh.ass',
      },
      {
        Type: 'Subtitle',
        Index: 3,
        Language: 'deu',
        Codec: 'subrip',
        IsExternal: true,
        Path: '/movie.de.srt',
      },
    ],
  }
  const result = refreshSubtitleSource(previous, fresh)
  assert.equal(result.DirectStreamUrl, previous.DirectStreamUrl)
  assert.deepEqual(
    result.MediaStreams?.filter((track) => track.Type !== 'Subtitle'),
    previous.MediaStreams?.filter((track) => track.Type !== 'Subtitle'),
  )
  assert.equal(
    result.MediaStreams?.filter((track) => track.Type === 'Subtitle').length,
    3,
  )
  assert.equal(
    remapSubtitleIndex(previous.MediaStreams!, result.MediaStreams!, 2),
    4,
  )
  assert.equal(
    remapSubtitleIndex(previous.MediaStreams!, result.MediaStreams!, 3),
    5,
  )
  assert.equal(
    remapSubtitleIndex(previous.MediaStreams!, result.MediaStreams!, -1),
    -1,
  )
  assert.equal(
    previous.MediaStreams?.length,
    4,
    'The negotiated snapshot is never mutated',
  )
})

test('a new external SRT at index zero shifts video, default audio and selected audio together', () => {
  const previous: MediaSourceInfo = {
    DefaultAudioStreamIndex: 1,
    MediaStreams: [
      { Type: 'Video', Index: 0 },
      { Type: 'Audio', Index: 1, Language: 'eng' },
      { Type: 'Audio', Index: 2, Language: 'fra' },
      { Type: 'Subtitle', Index: 3, Codec: 'PGSSUB', Language: 'chi' },
    ],
  }
  const fresh: MediaSourceInfo = {
    MediaStreams: [
      {
        Type: 'Subtitle',
        Index: 0,
        Codec: 'subrip',
        Language: 'fra',
        IsExternal: true,
      },
      ...previous.MediaStreams!.map((track) => ({
        ...track,
        Index: track.Index! + 1,
      })),
    ],
  }
  const updated = refreshSubtitleSource(previous, fresh)
  assert.equal(updated.DefaultAudioStreamIndex, 2)
  assert.equal(refreshedAudioIndex(previous, fresh, 2), 3)
  assert.deepEqual(
    updated.MediaStreams?.filter((t) => t.Type === 'Audio').map((t) => t.Index),
    [2, 3],
  )
  assert.equal(
    remapSubtitleIndex(previous.MediaStreams!, updated.MediaStreams!, 3),
    4,
  )
  assert.equal(
    updated.MediaStreams?.find((t) => t.Index === 0)?.Codec,
    'subrip',
  )
  assert.equal(refreshedAudioIndex(updated, previous, 3), 2)
})
