import type {
  MediaStream,
  MediaSourceInfo,
} from '@jellyfin/sdk/lib/generated-client/index.js'
import { normalizeAudioLanguage } from '@hollyfilms/shared/library'

// Keep only selection hints, never Jellyfin paths or delivery URLs.
function trackHint(track: MediaStream) {
  return {
    index: track.Index!,
    language: normalizeAudioLanguage(track.Language),
    forced: !!track.IsForced,
    hearingImpaired: !!track.IsHearingImpaired,
    external: !!track.IsExternal,
    codec: track.Codec ?? undefined,
  }
}

type TrackHint = ReturnType<typeof trackHint>
export type SubtitlePreference =
  'off' | { sourceId: string; primary: TrackHint; secondary?: TrackHint }

export function subtitlePreference(
  sourceId: string,
  primary: MediaStream,
  secondary?: MediaStream,
): SubtitlePreference {
  return {
    sourceId,
    primary: trackHint(primary),
    secondary: secondary && trackHint(secondary),
  }
}

export function restoreSubtitles(
  source: MediaSourceInfo,
  preference?: SubtitlePreference,
) {
  if (!preference) return
  if (preference === 'off') return { primary: -1, secondary: -1 }
  const sameSource = source.Id === preference.sourceId
  const tracks = (source.MediaStreams ?? []).filter(
    (track) =>
      track.Type === 'Subtitle' && track.Index != null && track.Index >= 0,
  )
  function find(hint?: TrackHint, exclude?: number) {
    if (!hint || !Number.isInteger(hint.index)) return
    const matches = tracks.filter((track) => {
      if (track.Index === exclude || !!track.IsForced !== hint.forced)
        return false
      const language = normalizeAudioLanguage(track.Language)
      return hint.language
        ? language === hint.language
        : !language && sameSource && track.Index === hint.index
    })
    const variants = matches.filter(
      (track) => !!track.IsHearingImpaired === hint.hearingImpaired,
    )
    return (
      (sameSource && variants.find((track) => track.Index === hint.index)) ||
      variants.find(
        (track) =>
          track.Codec === hint.codec && !!track.IsExternal === hint.external,
      ) ||
      variants[0] ||
      matches[0]
    )?.Index
  }
  const primary = find(preference.primary)
  if (primary == null) return
  return { primary, secondary: find(preference.secondary, primary) ?? -1 }
}

export function matchingSubtitle(
  previous: MediaStream,
  candidates: MediaStream[],
) {
  const subtitles = candidates.filter((track) => track.Type === 'Subtitle')
  const exact = previous.Path
    ? subtitles.find((track) => track.Path === previous.Path)
    : undefined
  if (exact) return exact
  const matching = subtitles.filter(
    (track) =>
      track.Language === previous.Language &&
      track.Codec === previous.Codec &&
      track.IsExternal === previous.IsExternal &&
      !!track.IsForced === !!previous.IsForced &&
      !!track.IsHearingImpaired === !!previous.IsHearingImpaired,
  )
  return (
    matching.find(
      (track) =>
        (track.Title ?? track.DisplayTitle) ===
        (previous.Title ?? previous.DisplayTitle),
    ) ??
    matching.find((track) => track.Index === previous.Index) ??
    (matching.length === 1 ? matching[0] : undefined)
  )
}
export function subtitleRevision(tracks: MediaStream[] = []) {
  const value = JSON.stringify(
    tracks
      .filter((track) => track.Type === 'Subtitle')
      .map((track) => [
        track.Index,
        track.Path ?? track.Title ?? track.DisplayTitle,
        track.Language,
        track.Codec,
      ]),
  )
  let hash = 2166136261
  for (let index = 0; index < value.length; index++)
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  return (hash >>> 0).toString(16)
}
// External subtitles may be inserted before the embedded streams. Match by
// audio ordinal, even when the old index now points at another audio stream.
export function refreshedAudioIndex(
  previous: MediaSourceInfo,
  fresh: MediaSourceInfo,
  index: number | null | undefined,
) {
  if (index == null) return index
  const audio = (source: MediaSourceInfo) =>
    (source.MediaStreams ?? []).filter((t) => t.Type === 'Audio')
  const old = audio(previous)
  const current = audio(fresh)
  if (!current.length) return index
  const selected = old.find((t) => t.Index === index)
  if (!selected) return undefined
  if (selected.IsExternal)
    return current.find(
      (t) => t.IsExternal && t.Path && t.Path === selected.Path,
    )?.Index
  const ordinal = old.filter((t) => !t.IsExternal).indexOf(selected)
  return current.filter((t) => !t.IsExternal)[ordinal]?.Index
}

export function refreshSubtitleSource<T extends MediaSourceInfo>(
  previous: T,
  fresh: MediaSourceInfo,
): T {
  return {
    ...previous,
    DefaultAudioStreamIndex:
      refreshedAudioIndex(previous, fresh, previous.DefaultAudioStreamIndex) ??
      fresh.DefaultAudioStreamIndex,
    MediaStreams: [
      ...(['Video', 'Audio'] as const).flatMap((type) => {
        const updated = (fresh.MediaStreams ?? []).filter(
          (t) => t.Type === type,
        )
        return updated.length
          ? updated
          : (previous.MediaStreams ?? []).filter((t) => t.Type === type)
      }),
      ...(previous.MediaStreams ?? []).filter(
        (t) => !['Subtitle', 'Audio', 'Video'].includes(t.Type ?? ''),
      ),
      ...(fresh.MediaStreams ?? [])
        .filter((track) => track.Type === 'Subtitle')
        .map((track) => ({
          ...matchingSubtitle(track, previous.MediaStreams ?? []),
          ...track,
          DeliveryMethod: track.IsExternal
            ? ('External' as const)
            : matchingSubtitle(track, previous.MediaStreams ?? [])
                ?.DeliveryMethod,
        })),
    ],
  }
}
export function remapSubtitleIndex(
  previous: MediaStream[],
  fresh: MediaStream[],
  index: number,
) {
  if (index < 0) return index
  const old = previous.find(
    (track) => track.Type === 'Subtitle' && track.Index === index,
  )
  return old ? (matchingSubtitle(old, fresh)?.Index ?? -1) : -1
}
