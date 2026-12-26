import { usePerformanceReducedMotion as useReducedMotion } from './performance/PerformanceProvider.tsx'
import {
  formatDecimal,
  formatNumber,
  localizeText,
  type Message,
} from './i18n/messages.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import { Tooltip } from './ui/Tooltip.tsx'
import { languageFlag } from './ui/language-flags.ts'
import { PlayerSessionActions } from './ui/PlayerSessionActions.tsx'
import { SubtitleOffset } from './ui/SubtitleOffset.tsx'
import {
  originalTiming,
  type Correction,
  type SyncSnapshot,
} from '@hollyfilms/shared/subtitle-sync'
import {
  subtitleCapabilities,
  useSubtitleTiming,
} from './playback/subtitle-sync.ts'
import { SubtitlePanel } from './ui/SubtitlePanel.tsx'
import { PlayerSubtitleTools } from './ui/PlayerSubtitleTools.tsx'
import { SubtitleSyncActions } from './ui/SubtitleSyncActions.tsx'
import { SubtitleAppearance } from './ui/SubtitleAppearance.tsx'
import {
  remapSubtitleIndex,
  restoreSubtitles,
  subtitlePreference,
  subtitleRevision,
  type SubtitlePreference,
} from './playback/subtitle-tracks.ts'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { Select } from './ui/Select.tsx'
import { Switch } from './ui/Switch.tsx'
import { TextInput } from './ui/TextInput.tsx'
import {
  PlayerSettingsPanel,
  type PlayerMenu,
} from './ui/PlayerSettingsPanel.tsx'
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, X } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { duration, ease } from './motion/tokens.ts'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { toMediaItem, type MediaItem } from '@hollyfilms/shared/library'
import { PlayerShell } from './ui/PlayerShell.tsx'
import { PlayerCaptions } from './ui/PlayerCaptions.tsx'
import { PlayerControls } from './ui/PlayerControls.tsx'
import { PlayerLoading } from './ui/PlayerLoading.tsx'
import {
  loadingRevealDelay,
  useLoadingStage,
} from './playback/use-loading-stage.ts'
import { timelinePreview } from './playback/timeline-preview.ts'
import { formatTime } from './playback/format-time.ts'
import { PlayerArtwork } from './ui/PlayerArtwork.tsx'
import {
  createPlaybackApi,
  itemTarget,
  ticksPerSecond,
  trackName,
} from './playback/playback-api.ts'
import { usePlayback } from './playback/use-playback.ts'
import { usePlayerSubtitles } from './playback/use-player-subtitles.ts'
import { useSubtitleClearance } from './playback/use-subtitle-clearance.ts'
import { useSyncPlay } from './playback/use-sync-play.ts'
import { usePlaybackDevices } from './playback/use-playback-devices.ts'
import { useMediaSession } from './playback/use-media-session.ts'
import type { PlaybackTarget, StreamOptions } from './playback/playback-api.ts'
import type { RemoteControlMessage } from './playback/remote-commands.ts'
import type { AppRoute } from './app-route.ts'
import {
  readPlaybackPreferences,
  savePlaybackPreferences,
} from './playback/preferences.ts'
import { registerPlaybackGuard } from './use-app-route.ts'

const segmentLabels: Partial<Record<string, Message>> = {
  Intro: 'Passer l’introduction',
  Outro: 'Passer le générique',
  Recap: 'Passer le résumé',
  Preview: 'Passer l’aperçu',
  Commercial: 'Passer la publicité',
}

const qualities = [
  [0, 'auto', 0],
  [40_000_000, 'mbps', 40],
  [20_000_000, 'mbps', 20],
  [10_000_000, 'mbps', 10],
  [6_000_000, 'mbps', 6],
  [3_000_000, 'mbps', 3],
  [1_500_000, 'mbps', 1.5],
  [720_000, 'kbps', 720],
  [420_000, 'kbps', 420],
] as const

// Keep the controls mounted for their fade and focus restoration. Once inert,
// ticks only need to update the player, not its sliders, tooltips and icons.
const PlaybackControls = memo(
  PlayerControls,
  (previous, next) => previous.visible === false && next.visible === false,
)

function SegmentPrompt({
  label,
  activate,
}: {
  label: string
  activate: () => void
}) {
  const present = useIsPresent()
  const reduced = useReducedMotion()
  return (
    <motion.button
      initial={reduced ? false : { opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{
        opacity: 0,
        x: reduced ? 0 : 4,
        transition: { duration: reduced ? 0 : duration.press },
      }}
      transition={{ duration: reduced ? 0 : duration.micro, ease: ease.out }}
      className="player-skip glass-control"
      type="button"
      inert={!present}
      aria-hidden={!present}
      onClick={activate}
    >
      {label}
    </motion.button>
  )
}

export function PlaybackPlayer({
  item,
  session,
  userId,
  resume,
  onClose,
  initialOptions,
  initialQueue,
  queuedNext,
  queuedLast,
  remoteCommand,
  initialPaused,
  openedAt,
  initialSecondarySubtitle,
  initialSyncGroup,
  onLocationChange,
}: {
  item: MediaItem
  session: JellyfinSession
  userId: string
  resume: boolean
  onClose: (options?: { skipNavigate?: boolean }) => void
  initialOptions?: StreamOptions
  initialQueue?: PlaybackTarget[]
  queuedNext?: PlaybackTarget[]
  queuedLast?: PlaybackTarget[]
  remoteCommand?: RemoteControlMessage
  initialPaused?: boolean
  openedAt?: number
  initialSecondarySubtitle?: number
  initialSyncGroup?: string
  onLocationChange?: (location: Partial<AppRoute>, previousId: string) => void
}) {
  const { t, locale } = useI18n()
  const queryClient = useQueryClient()
  const stageRef = useRef<HTMLDivElement>(null)
  const api = useMemo(
    () => createPlaybackApi(session, userId),
    [session, userId],
  )
  const [saved] = useState(() => readPlaybackPreferences(userId))
  const [continueOpening] = useState(
    () => openedAt !== undefined && Date.now() - openedAt >= loadingRevealDelay,
  )
  const player = usePlayback(
    api,
    {
      id: item.id,
      title: item.episode ? item.title + ' · ' + item.episode : item.title,
      kind: item.kind,
      seriesId: item.seriesId,
      start: resume ? (item.playbackPosition ?? 0) : 0,
    },
    { bitrate: saved.bitrate || undefined, ...initialOptions },
    {
      volume: saved.volume,
      muted: saved.muted,
      rate: saved.rate,
    },
    initialPaused,
    openedAt,
  )
  const {
    playback,
    videoRef,
    media: localMedia,
    state: localState,
    preferences,
    refreshSubtitles,
  } = player
  const devices = usePlaybackDevices(api)
  const closing = useRef(false)
  const [leavePrompt, setLeavePrompt] = useState(false)
  const leaveDialogRef = useRef<HTMLDialogElement>(null)
  const leaveTitleId = useId()
  const leaveDescId = useId()
  const leaveResolveRef = useRef<((allow: boolean) => void) | null>(null)
  const leaveTriggerRef = useRef<HTMLElement | null>(null)
  const confirmLeavePlayback = useEffectEvent(
    () =>
      new Promise<boolean>((resolve) => {
        if (closing.current) {
          resolve(true)
          return
        }
        leaveResolveRef.current?.(false)
        leaveResolveRef.current = resolve
        leaveTriggerRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null
        setLeavePrompt(true)
      }),
  )
  useEffect(() => {
    const playId = player.requestedTarget.id
    const unregister = registerPlaybackGuard({
      playId,
      confirmLeave: () => confirmLeavePlayback(),
    })
    return () => {
      unregister()
      if (leaveResolveRef.current) {
        const resolve = leaveResolveRef.current
        leaveResolveRef.current = null
        resolve(false)
      }
    }
  }, [player.requestedTarget.id])
  useLayoutEffect(() => {
    const modal = leaveDialogRef.current
    if (!leavePrompt || !modal) return
    if (!modal.open) modal.showModal()
    return () => {
      if (modal.open) modal.close()
    }
  }, [leavePrompt])
  const media = devices.destination ? devices.status : localMedia
  const state = devices.destination ? 'playing' : localState
  const wait = devices.destination ? null : player.wait
  const waitStage = useLoadingStage(wait?.since)
  const seekPosition =
    wait?.operation === 'seeking' && waitStage > 0 ? wait.position : undefined
  const target = devices.target ?? playback?.target
  const source = playback?.stream.source
  const knownBitrates = [source?.Bitrate, player.options.bitrate].filter(
    (rate): rate is number => rate != null && rate > 0,
  )
  const lowerBitrate =
    source?.SupportsTranscoding && knownBitrates.length
      ? qualities.find(
          ([rate]) => rate > 0 && rate < Math.min(...knownBitrates),
        )?.[0]
      : undefined
  const [selectedSubtitle, setSelectedSubtitle] = useState<number | undefined>(
    initialOptions?.subtitle,
  )
  const [preferredSubtitles, setPreferredSubtitles] = useState(
    saved.subtitleTracks,
  )
  const [secondarySubtitle, setSecondarySubtitle] = useState(
    initialOptions?.subtitle === -1 ? -1 : initialSecondarySubtitle,
  )
  const pendingCaptionToggle = useRef(false)
  const pendingChapterSteps = useRef<(-1 | 1)[]>([])
  const tracks = source?.MediaStreams ?? []
  const subtitles = tracks.filter(
    (track) =>
      track.Type === 'Subtitle' && track.Index != null && track.Index >= 0,
  )
  const tracksReady = player.requestIsActive && source?.MediaStreams != null
  // An explicit link owns both slots. Match saved languages only once the
  // requested source is active, never against the previous episode's indices.
  const restored = useMemo(
    () =>
      tracksReady && selectedSubtitle == null && secondarySubtitle == null
        ? restoreSubtitles(source, preferredSubtitles)
        : undefined,
    [
      tracksReady,
      selectedSubtitle,
      secondarySubtitle,
      source,
      preferredSubtitles,
    ],
  )
  const requestedPrimary =
    selectedSubtitle ?? restored?.primary ?? source?.DefaultSubtitleStreamIndex
  const requestedSecondary = secondarySubtitle ?? restored?.secondary
  const primaryTrack = subtitles.find(
    (track) => track.Index === requestedPrimary,
  )
  const primary = primaryTrack?.Index ?? -1
  const secondaryTrack =
    primaryTrack &&
    subtitles.find(
      (track) => track.Index === requestedSecondary && track.Index !== primary,
    )
  const secondary = secondaryTrack?.Index ?? -1
  const locationSubtitle =
    (selectedSubtitle != null || restored) && tracksReady
      ? primary
      : (selectedSubtitle ?? player.options.subtitle)
  const locationSecondary = tracksReady ? secondary : secondarySubtitle
  // Keep the URL choices through negotiation. Once the tracks arrive, discard
  // expired indices so selecting a primary later cannot revive an orphaned track.
  useEffect(() => {
    if (!tracksReady) return
    if (restored || (selectedSubtitle != null && selectedSubtitle !== primary))
      setSelectedSubtitle(primary)
    if (secondarySubtitle !== secondary) setSecondarySubtitle(secondary)
  }, [
    tracksReady,
    restored,
    selectedSubtitle,
    primary,
    secondarySubtitle,
    secondary,
  ])
  const locationSource = player.requestIsActive
    ? source?.Id
    : player.options.sourceId
  const requested = player.requestedTarget
  const reportedId = useRef(item.id)
  const locationReady =
    (localState === 'ready' || localState === 'playing') &&
    player.requestIsActive
  const locationTime = Math.floor(
    locationReady ? localMedia.position : requested.start,
  )
  const locationPaused = locationReady
    ? localMedia.paused
    : player.requestedPaused
  useEffect(() => {
    if (localState === 'stopped' || closing.current) return
    onLocationChange?.(
      {
        play: requested.id,
        time: locationTime,
        paused: locationPaused,
        source: locationSource,
        audio: player.options.audio,
        subtitle: locationSubtitle,
        secondarySubtitle: locationSecondary,
      },
      reportedId.current,
    )
    reportedId.current = requested.id
  }, [
    onLocationChange,
    requested.id,
    locationTime,
    locationPaused,
    localState,
    locationSource,
    player.options.audio,
    locationSubtitle,
    locationSecondary,
  ])
  const reduced = useReducedMotion()
  const [menu, setMenu] = useState<PlayerMenu>()
  const menuTrigger = useRef<HTMLElement | null>(null)
  const [groupName, setGroupName] = useState('')
  const [syncInputError, setSyncInputError] = useState('')
  const [inviteCopied, setInviteCopied] = useState(false)
  const [inviteCopyFailed, setInviteCopyFailed] = useState(false)
  const inviteTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  useEffect(() => () => clearTimeout(inviteTimerRef.current), [])
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const shortcutsTriggerRef = useRef<HTMLElement | null>(null)
  const shortcutsDialogRef = useRef<HTMLDivElement>(null)
  const shortcutsTitleId = useId()
  const [fullscreen, setFullscreen] = useState(false)
  const [pip, setPip] = useState(false)
  const [fit, setFit] = useState(saved.fit)
  type Slot = 'primary' | 'secondary'
  const [editor, setEditor] = useState<{
    opening: number
    key: string
    slot: Slot
    initial?: SyncSnapshot
    draft: Correction
  }>()
  const syncOpening = useRef(0)
  const syncTrigger = useRef<HTMLButtonElement | null>(null)
  const restoreFocusAfterOffset = useRef(false)
  const closeOffset = useCallback(() => {
    restoreFocusAfterOffset.current = true
    setEditor(undefined)
    setControlsVisible(true)
  }, [])
  const [subtitleStyles, setSubtitleStyles] = useState(saved.subtitleStyles)
  const filterId = useId()
  const [autoNext, setAutoNext] = useState(saved.autoNext)
  const [askAfterEpisodes, setAskAfterEpisodes] = useState(
    saved.askAfterEpisodes,
  )
  const [singleKeyShortcuts, setSingleKeyShortcuts] = useState(
    saved.singleKeyShortcuts,
  )
  const [continueNext, setContinueNext] = useState<PlaybackTarget>()
  const [upNextCancelledId, setUpNextCancelledId] = useState<string>()
  const upNextCancelledRef = useRef<string | undefined>(undefined)
  const [upNextSeconds, setUpNextSeconds] = useState<number | null>(null)
  const watched = useRef(0)
  const [repeat, setRepeat] = useState<
    'RepeatNone' | 'RepeatOne' | 'RepeatAll'
  >('RepeatNone')
  const [shuffle, setShuffle] = useState(false)
  const [subtitleProblem, setSubtitleProblem] = useState('')
  const [controlsHovered, setControlsHovered] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const keyboardNavigation = useRef(false)
  const videoPointerType = useRef('')
  const lastVideoPointerType = useRef('')
  const lastTap = useRef<{
    time: number
    zone: 'left' | 'center' | 'right'
    wasVisible: boolean
  } | null>(null)
  const [tapSeek, setTapSeek] = useState<{
    direction: -1 | 1
    key: number
  }>()
  const tapSeekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  useEffect(() => () => clearTimeout(tapSeekTimer.current), [])
  type ControlResponse = 'transport' | 'seek' | 'volume' | 'captions'
  const [controlResponse, setControlResponse] = useState<ControlResponse>()
  const responseTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(responseTimer.current), [])
  function cueControl(control: ControlResponse) {
    clearTimeout(responseTimer.current)
    setControlResponse(control)
    responseTimer.current = setTimeout(() => setControlResponse(undefined), 650)
  }
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const video = videoRef.current
  const targetId = target?.id ?? (item.kind === 'Série' ? undefined : item.id)
  // Chapters, skip markers and the queue can arrive under the playing film.
  // An explicit menu request or a remote player still gets them immediately.
  const metadataReady = Boolean(player.hasFrame || devices.destination || menu)
  const details = useQuery({
    queryKey: ['playback-details', session.deviceId, userId, targetId],
    queryFn: ({ signal }) => api.details(targetId!, signal),
    enabled: metadataReady && Boolean(targetId),
    retry: false,
    staleTime: 60_000,
  })
  const segments = useQuery({
    queryKey: ['playback-segments', session.deviceId, userId, targetId],
    queryFn: ({ signal }) => api.segments(targetId!, signal),
    enabled: metadataReady && Boolean(targetId),
    retry: false,
    staleTime: 60_000,
  })
  const queue = useQuery({
    queryKey: [
      'playback-queue',
      session.deviceId,
      userId,
      target?.seriesId ?? target?.id,
    ],
    queryFn: ({ signal }) => api.queue(target!, signal),
    enabled: metadataReady && Boolean(target) && !initialQueue,
    retry: false,
    staleTime: 60_000,
  })
  const trailers = useQuery({
    queryKey: ['playback-trailers', session.deviceId, userId, item.id],
    queryFn: () => api.trailers(item.id),
    enabled: menu === 'trailers',
    retry: false,
  })
  const lyrics = useQuery({
    queryKey: ['playback-lyrics', session.deviceId, userId, targetId],
    queryFn: ({ signal }) => api.lyrics(targetId!, signal),
    enabled: menu === 'lyrics' && Boolean(targetId),
    retry: false,
  })
  const currentQueue = useMemo(() => {
    const items = initialQueue ?? queue.data ?? (target ? [target] : [])
    const insertion = items.findIndex((entry) => entry.id === target?.id) + 1
    const combined = [
      ...items.slice(0, insertion),
      ...(queuedNext ?? []),
      ...items.slice(insertion),
      ...(queuedLast ?? []),
    ]
    return [...new Map(combined.map((entry) => [entry.id, entry])).values()]
  }, [initialQueue, queue.data, target, queuedNext, queuedLast])
  const sync = useSyncPlay(api, videoRef, {
    target: playback?.target,
    queue: currentQueue,
    position: localMedia.position,
    seek: player.seek,
    open: (entry, paused) => open(entry, entry.start, paused),
  })
  const index = currentQueue.findIndex((entry) => entry.id === target?.id)
  const previous = index > 0 ? currentQueue[index - 1] : undefined
  const next =
    currentQueue[index + 1] ??
    (repeat === 'RepeatAll' && currentQueue.length > 1
      ? currentQueue[0]
      : undefined)
  const audioOnly = Boolean(
    source && !tracks.some((track) => track.Type === 'Video'),
  )
  const audio = tracks.filter(
    (track) => track.Type === 'Audio' && track.Index != null,
  )
  const subtitlesKey = useMemo(
    () => subtitleRevision(source?.MediaStreams ?? []),
    [source?.MediaStreams],
  )
  const subtitleSelection = useRef({ primary: -1, secondary: -1 })
  const latestSubtitlePlayback = useRef(playback)
  latestSubtitlePlayback.current = playback
  subtitleSelection.current = { primary, secondary }
  const reloadSubtitles = useCallback(async () => {
    if (!playback) return
    const data = await api.details(
      playback.target.id,
      new AbortController().signal,
    )
    if (
      latestSubtitlePlayback.current?.target.id !== playback.target.id ||
      latestSubtitlePlayback.current?.stream.source.Id !==
        playback.stream.source.Id
    )
      return
    const fresh = data.MediaSources?.length
      ? data.MediaSources
      : [{ Id: data.Id, MediaStreams: data.MediaStreams }]
    const updated = fresh.find(
      (entry) => entry.Id === playback.stream.source.Id,
    )
    if (!updated) return
    const selected = subtitleSelection.current
    const previous =
      latestSubtitlePlayback.current.stream.source.MediaStreams ?? []
    if (
      subtitleRevision(previous) ===
      subtitleRevision(updated.MediaStreams ?? [])
    )
      return

    const remappedPrimary = remapSubtitleIndex(
      previous,
      updated.MediaStreams ?? [],
      selected.primary,
    )
    setSelectedSubtitle(remappedPrimary)
    preferences.current.subtitle = remappedPrimary
    setSecondarySubtitle(
      remappedPrimary < 0
        ? -1
        : remapSubtitleIndex(
            previous,
            updated.MediaStreams ?? [],
            selected.secondary,
          ),
    )
    refreshSubtitles(playback.target.id, fresh)
  }, [api, playback, preferences, refreshSubtitles])
  const splitCaptions = Boolean(
    primaryTrack &&
    secondaryTrack &&
    (player.options.burnSubtitle ||
      [primaryTrack, secondaryTrack].some(
        (track) =>
          track.DeliveryMethod === 'Encode' ||
          /pgs|dvd|vobsub/i.test(track.Codec ?? ''),
      )),
  )
  const activeAudio =
    player.options.audio ??
    source?.DefaultAudioStreamIndex ??
    (audio.length === 1
      ? audio[0].Index
      : audio.find((a) => a.IsDefault)?.Index)
  const pathFor = (track?: typeof primaryTrack) =>
    target && source?.Id && activeAudio != null && track?.Index != null
      ? [target.id, source.Id, activeAudio, track.Index]
          .map(String)
          .map(encodeURIComponent)
          .join('/')
      : undefined
  const caps = {
    primary: subtitleCapabilities(
      primaryTrack,
      !!devices.destination,
      !!player.options.burnSubtitle,
      !!sync.group,
    ),
    secondary: subtitleCapabilities(
      secondaryTrack,
      !!devices.destination,
      false,
      !!sync.group,
    ),
  }
  const primaryTiming = useSubtitleTiming(
    session,
    userId,
    caps.primary.adjust ? pathFor(primaryTrack) : undefined,
    subtitlesKey,
  )
  const secondaryTiming = useSubtitleTiming(
    session,
    userId,
    caps.secondary.adjust ? pathFor(secondaryTrack) : undefined,
    subtitlesKey,
  )
  const services = { primary: primaryTiming, secondary: secondaryTiming }
  const editorKey = [
    userId,
    target?.id,
    source?.Id,
    activeAudio,
    primary,
    secondary,
    subtitlesKey,
    !!devices.destination,
    !!sync.group,
    !!player.options.burnSubtitle,
  ].join('|')
  const sameRevision =
    !editor?.initial ||
    editor.initial.fingerprint === services[editor.slot].snapshot?.fingerprint
  const offsetOpen = !!editor && editor.key === editorKey && sameRevision
  useEffect(() => {
    setEditor((current) =>
      current && (current.key !== editorKey || !sameRevision)
        ? undefined
        : current,
    )
  }, [editorKey, sameRevision])
  useLayoutEffect(() => {
    if (offsetOpen || !restoreFocusAfterOffset.current) return
    restoreFocusAfterOffset.current = false
    if (
      syncTrigger.current?.isConnected &&
      !syncTrigger.current.closest('[inert]')
    ) {
      syncTrigger.current.focus({ preventScroll: true })
      return
    }
    videoRef.current
      ?.closest('.player-viewport')
      ?.querySelector<HTMLButtonElement>(
        '.player-controls [data-subtitles-trigger]',
      )
      ?.focus({ preventScroll: true })
  }, [offsetOpen, videoRef])
  function openSync(slot: Slot, trigger: HTMLButtonElement) {
    syncTrigger.current = trigger
    const snapshot = services[slot].snapshot
    const initial = snapshot && {
      ...snapshot,
      canAnalyze: caps[slot].analyze && snapshot.canAnalyze,
    }
    setEditor({
      opening: ++syncOpening.current,
      slot,
      key: editorKey,
      initial,
      draft: initial?.correction ?? originalTiming,
    })
    setMenu(undefined)
  }
  const timingFor = (slot: Slot) =>
    offsetOpen && editor.slot === slot
      ? editor.draft
      : (services[slot].snapshot?.correction ?? originalTiming)
  const captions = usePlayerSubtitles({
    api,
    videoRef,
    playback: devices.destination ? undefined : playback,
    primary: player.options.burnSubtitle ? undefined : primaryTrack,
    secondary: secondaryTrack,
    split: splitCaptions,
    styles: subtitleStyles,
    corrections: {
      primary: timingFor('primary'),
      secondary: timingFor('secondary'),
    },
    onError: setSubtitleProblem,
  })
  const chapters = details.data?.Chapters ?? []
  const chapterMarkers = useMemo(
    () =>
      details.data?.Chapters?.map((chapter) => ({
        position: (chapter.StartPositionTicks ?? 0) / ticksPerSecond,
        label: chapter.Name ?? t('Chapitre'),
      })),
    [details.data?.Chapters, t],
  )
  const activeSegment = segments.data?.find(
    (segment) =>
      segment.Type &&
      segmentLabels[segment.Type] &&
      media.position >= (segment.StartTicks ?? 0) / ticksPerSecond &&
      media.position < (segment.EndTicks ?? 0) / ticksPerSecond,
  )
  const statusVisible =
    state === 'playing' || state === 'ready' || wait?.operation === 'seeking'
  const showControls =
    statusVisible &&
    (seekPosition !== undefined ||
      controlsVisible ||
      controlsHovered ||
      media.paused ||
      Boolean(menu) ||
      offsetOpen)
  const currentLyric = lyrics.data?.findLastIndex(
    (line) =>
      line.Start != null && line.Start / ticksPerSecond <= media.position,
  )
  useSubtitleClearance(stageRef, showControls)

  const canShowUpNext = Boolean(
    statusVisible &&
    autoNext &&
    next &&
    !sync.group &&
    !devices.destination &&
    repeat !== 'RepeatOne' &&
    !continueNext &&
    target &&
    upNextCancelledId !== target.id,
  )
  const advanceToNext = useEffectEvent(() => {
    if (!target || !next) return
    const choices = shuffle
      ? currentQueue.filter((entry) => entry.id !== target.id)
      : []
    const following = choices.length
      ? choices[Math.floor(Math.random() * choices.length)]
      : next
    if (target.kind === 'Épisode') watched.current++
    if (askAfterEpisodes && watched.current >= 3) {
      setContinueNext(following)
    } else open(following)
  })
  const joinedInitialSync = useRef(false)
  const joinInitialSyncGroup = useEffectEvent((groupId: string) => {
    void sync.list().then(() => sync.join(groupId))
  })
  useEffect(() => {
    if (!initialSyncGroup || joinedInitialSync.current || !target?.id) return
    joinedInitialSync.current = true
    joinInitialSyncGroup(initialSyncGroup)
  }, [initialSyncGroup, target?.id])
  useEffect(() => {
    if (shortcutsOpen)
      shortcutsDialogRef.current?.focus({ preventScroll: true })
  }, [shortcutsOpen])
  useEffect(() => {
    if (!canShowUpNext) {
      if (upNextSeconds !== null) setUpNextSeconds(null)
      return
    }
    if (media.duration > 15 && media.position >= media.duration - 10) {
      if (upNextSeconds === null) setUpNextSeconds(10)
    } else if (
      !player.ended &&
      upNextSeconds !== null &&
      media.duration > 0 &&
      media.position < media.duration - 15
    ) {
      setUpNextSeconds(null)
    }
  }, [
    canShowUpNext,
    media.duration,
    media.position,
    player.ended,
    upNextSeconds,
  ])
  useEffect(() => {
    if (upNextSeconds === null || !canShowUpNext) return
    if (upNextSeconds <= 0) {
      setUpNextSeconds(null)
      advanceToNext()
      return
    }
    if (media.paused && !player.ended) return
    const timer = setTimeout(
      () =>
        setUpNextSeconds((seconds) =>
          seconds != null && seconds > 0 ? seconds - 1 : seconds,
        ),
      1000,
    )
    return () => clearTimeout(timer)
  }, [upNextSeconds, canShowUpNext, media.paused, player.ended])

  const scheduleControlsHide = useCallback(() => {
    clearTimeout(controlsTimer.current)
    controlsTimer.current = setTimeout(() => {
      const focused = document.activeElement
      if (
        keyboardNavigation.current &&
        focused?.closest('.player-controls, .player-heading-actions')
      )
        return
      setControlsVisible(false)
    }, 3500)
  }, [])

  useEffect(() => {
    if (statusVisible && !media.paused) scheduleControlsHide()
    return () => clearTimeout(controlsTimer.current)
  }, [statusVisible, media.paused, scheduleControlsHide])

  useEffect(() => {
    savePlaybackPreferences(userId, {
      volume: localMedia.volume,
      muted: localMedia.muted,
      rate: localMedia.rate,
      fit,
      autoNext,
      askAfterEpisodes,
      bitrate: player.preferredBitrate ?? 0,
      singleKeyShortcuts,
    })
  }, [
    userId,
    localMedia.volume,
    localMedia.muted,
    localMedia.rate,
    fit,
    autoNext,
    askAfterEpisodes,
    player.preferredBitrate,
    singleKeyShortcuts,
  ])

  useEffect(() => {
    const element = videoRef.current
    if (!element) return
    const syncFullscreen = () =>
      setFullscreen(Boolean(document.fullscreenElement))
    const onEnter = () => setPip(true)
    const onExit = () => setPip(false)
    document.addEventListener('fullscreenchange', syncFullscreen)
    element.addEventListener('enterpictureinpicture', onEnter)
    element.addEventListener('leavepictureinpicture', onExit)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
      element.removeEventListener('enterpictureinpicture', onEnter)
      element.removeEventListener('leavepictureinpicture', onExit)
    }
  }, [videoRef])

  useEffect(() => {
    preferences.current.queue = currentQueue
    preferences.current.repeat = repeat
    preferences.current.shuffle = shuffle
    preferences.current.audio = player.options.audio
    preferences.current.subtitle = primary
  }, [
    preferences,
    currentQueue,
    repeat,
    shuffle,
    player.options.audio,
    primary,
  ])

  function revealControls() {
    setControlsVisible(true)
    scheduleControlsHide()
  }

  function holdControls(hovered: boolean) {
    setControlsHovered(hovered)
    if (!hovered) revealControls()
  }

  function open(
    entry: NonNullable<typeof target>,
    start = entry.start,
    paused = false,
  ) {
    pendingCaptionToggle.current = false
    pendingChapterSteps.current = []
    setSelectedSubtitle(undefined)
    setSecondarySubtitle(undefined)
    setSubtitleProblem('')
    setContinueNext(undefined)
    upNextCancelledRef.current = undefined
    setUpNextCancelledId(undefined)
    setUpNextSeconds(null)
    clearTimeout(inviteTimerRef.current)
    setInviteCopied(false)
    setInviteCopyFailed(false)
    setShortcutsOpen(false)
    setMenu(undefined)
    player.open({ ...entry, start }, paused)
  }

  // Ended is reset when the new load takes ownership of the video element.
  useEffect(() => {
    if (!player.ended || !target || devices.destination) return
    if (sync.group) {
      sync.step(1)
      return
    }
    if (repeat === 'RepeatOne') {
      player.seek(0)
      void videoRef.current?.play().catch(() => {})
    } else if (autoNext && next) {
      if (upNextCancelledRef.current === target.id) return
      setUpNextSeconds((current) => (current === null ? 10 : current))
    }
    // Only handle the transition into the ended state.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [player.ended])

  function close(options?: { skipNavigate?: boolean }) {
    if (closing.current) return
    closing.current = true
    if (document.pictureInPictureElement)
      void document.exitPictureInPicture().catch(() => {})
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {})
    // Stop media synchronously; reports and remote teardown must not block navigation.
    const cleanup = Promise.allSettled([
      sync.leave(),
      devices.disconnect(),
      player.close(),
    ])
    onClose(options)
    void cleanup.then(() => {
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      void queryClient.invalidateQueries({ queryKey: ['library-resume'] })
    })
  }

  function fullscreenToggle() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      const element = videoRef.current
      const viewport = element?.closest('.player-viewport')
      if (viewport?.requestFullscreen)
        void viewport.requestFullscreen().catch(() => {})
      else
        (
          element as
            (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
        )?.webkitEnterFullscreen?.()
    }
  }

  function toggle() {
    if (devices.destination) devices.toggle()
    else setPaused(!player.isPaused())
  }
  function setPaused(paused: boolean) {
    if (devices.destination) {
      devices.setPaused(paused)
      return
    }
    videoRef.current?.dispatchEvent(
      new CustomEvent('subtitle-user-playback', { detail: { paused } }),
    )
    if (sync.group) sync.setPaused(paused)
    else player.setPaused(paused)
  }
  function seek(seconds: number) {
    pendingChapterSteps.current = []
    videoRef.current?.dispatchEvent(new Event('subtitle-user-seek'))
    if (devices.destination) devices.seek(seconds)
    else if (sync.group) sync.seek(seconds)
    else player.seek(seconds)
  }
  function step(direction: -1 | 1) {
    if (devices.destination) devices.step(direction)
    else if (sync.group) sync.step(direction)
    else {
      const entry = direction > 0 ? next : previous
      if (entry) open(entry)
    }
  }
  function volume(value: number) {
    if (devices.destination) {
      devices.volume(Math.max(0, Math.min(1, value)))
      return
    }
    if (videoRef.current) {
      videoRef.current.volume = Math.max(0, Math.min(1, value))
      videoRef.current.muted = false
    }
  }
  function mute() {
    if (devices.destination) {
      devices.mute()
      return
    }
    if (videoRef.current) videoRef.current.muted = !videoRef.current.muted
  }
  function rememberSubtitles(choice: SubtitlePreference) {
    setPreferredSubtitles(choice)
    savePlaybackPreferences(userId, { subtitleTracks: choice })
  }
  function subtitle(value: number, remember = true) {
    if (remember && tracksReady) {
      const track = subtitles.find((entry) => entry.Index === value)
      if (value === -1) rememberSubtitles('off')
      else if (track)
        rememberSubtitles(
          subtitlePreference(
            source.Id,
            track,
            value === secondary ? undefined : secondaryTrack,
          ),
        )
    }
    setSelectedSubtitle(value)
    if (value < 0 || value === secondarySubtitle) setSecondarySubtitle(-1)
    setSubtitleProblem('')
    preferences.current.subtitle = value
    if (player.options.burnSubtitle) {
      player.replaceStream({
        subtitle: value,
        burnSubtitle: false,
        forceTranscode: Boolean(
          player.options.audio != null || player.options.bitrate,
        ),
      })
    } else {
      player.report.current()
    }
  }
  function audioSelect(value: number) {
    player.replaceStream({
      audio: value,
      subtitle: primary,
      forceTranscode: true,
    })
  }
  function openMenu(nextMenu: PlayerMenu, trigger?: HTMLButtonElement) {
    if (trigger) menuTrigger.current = trigger
    else if (document.activeElement instanceof HTMLElement)
      menuTrigger.current = document.activeElement
    setShortcutsOpen(false)
    setMenu(nextMenu)
  }
  function closeMenu() {
    setMenu(undefined)
    const target = currentMenuTrigger() ?? videoRef.current
    target?.focus({ preventScroll: true })
  }
  function currentMenuTrigger() {
    const trigger = menuTrigger.current
    if (!trigger || trigger.isConnected) return trigger
    // A stream replacement may temporarily remove the transport controls.
    const key = trigger.dataset.playerMenuTrigger
    return key
      ? stageRef.current
          ?.closest('.player-viewport')
          ?.querySelector<HTMLButtonElement>(
            `[data-player-menu-trigger="${key}"]`,
          )
      : undefined
  }
  function toggleMenu(nextMenu: PlayerMenu, trigger: HTMLButtonElement) {
    if (menu === nextMenu) closeMenu()
    else openMenu(nextMenu, trigger)
  }

  useMediaSession(statusVisible ? (target?.title ?? item.title) : undefined, {
    position: media.position,
    duration: media.duration,
    rate: media.rate,
    paused: media.paused,
    setPaused,
    seek,
    step,
    stop: () => void close(),
  })

  useEffect(() => {
    if (!remoteCommand) return
    if (remoteCommand.MessageType === 'Playstate') {
      const command = remoteCommand.Data
      switch (command?.Command) {
        case 'Pause':
          setPaused(true)
          break
        case 'Unpause':
          setPaused(false)
          break
        case 'PlayPause':
          toggle()
          break
        case 'Stop':
          void close()
          break
        case 'Seek':
          seek((command.SeekPositionTicks ?? 0) / ticksPerSecond)
          break
        case 'PreviousTrack':
          step(-1)
          break
        case 'NextTrack':
          step(1)
          break
        case 'Rewind':
          seek(media.position - 10)
          break
        case 'FastForward':
          seek(media.position + 30)
          break
      }
    } else {
      const command = remoteCommand.Data
      const args = command?.Arguments
      switch (command?.Name) {
        case 'Mute':
          if (!media.muted) mute()
          break
        case 'Unmute':
          if (media.muted) mute()
          break
        case 'ToggleMute':
          mute()
          break
        case 'SetVolume':
          if (Number.isFinite(Number(args?.Volume)))
            volume(Number(args?.Volume) / 100)
          break
        case 'VolumeUp':
          volume(media.volume + 0.05)
          break
        case 'VolumeDown':
          volume(media.volume - 0.05)
          break
        case 'SetAudioStreamIndex':
          if (Number.isInteger(Number(args?.Index)))
            audioSelect(Number(args?.Index))
          break
        case 'SetSubtitleStreamIndex':
          if (Number.isInteger(Number(args?.Index)))
            subtitle(Number(args?.Index), false)
          break
        case 'ToggleFullscreen':
          fullscreenToggle()
          break
      }
    }
    // Server commands execute once per message, using the current controls.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [remoteCommand])

  function trickplay(position: number) {
    return timelinePreview(details.data, source?.Id, position, api.previewUrl)
  }

  function toggleCaptions() {
    subtitle(primary >= 0 ? -1 : (subtitles[0]?.Index ?? -1))
  }

  function stepChapters(steps: (-1 | 1)[]) {
    if (!chapters.length) return
    let position = media.position
    for (const step of steps) {
      const chapter =
        step < 0
          ? chapters.findLast(
              (entry) =>
                (entry.StartPositionTicks ?? 0) / ticksPerSecond < position - 2,
            )
          : chapters.find(
              (entry) =>
                (entry.StartPositionTicks ?? 0) / ticksPerSecond > position + 1,
            )
      if (chapter?.StartPositionTicks != null || step < 0)
        position = (chapter?.StartPositionTicks ?? 0) / ticksPerSecond
    }
    if (position !== media.position) seek(position)
  }

  const applyPendingShortcuts = useEffectEvent(() => {
    if (tracksReady && pendingCaptionToggle.current) {
      pendingCaptionToggle.current = false
      toggleCaptions()
    }
    if (details.data && pendingChapterSteps.current.length) {
      const steps = pendingChapterSteps.current
      pendingChapterSteps.current = []
      stepChapters(steps)
    }
  })
  useEffect(() => {
    applyPendingShortcuts()
  }, [tracksReady, details.data])

  function handleShortcut(event: KeyboardEvent<HTMLDialogElement>) {
    const origin = event.target
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !(origin instanceof Element) ||
      origin.closest('dialog') !== event.currentTarget ||
      (origin instanceof HTMLElement && origin.isContentEditable) ||
      origin.closest(
        'input, textarea, select, [role="slider"], [role="combobox"], [role="listbox"], [role="option"]',
      )
    )
      return

    const key = event.key.toLowerCase()
    if (
      (key === ' ' || ['k', 'j', 'l', 'm', 'f', 'c', '?'].includes(key)) &&
      origin.closest(
        'button, [role="button"], summary, a[href], input, select, textarea, [contenteditable="true"]',
      )
    )
      return
    if (!singleKeyShortcuts && ['k', 'j', 'l', 'm', 'f', 'c'].includes(key))
      return
    if (event.repeat && [' ', 'k', 'm', 'c', 'f'].includes(key)) {
      event.preventDefault()
      return
    }
    switch (key) {
      case 'escape':
        if (shortcutsOpen) {
          setShortcutsOpen(false)
          shortcutsTriggerRef.current?.focus({ preventScroll: true })
          break
        }
        if (!menu) return
        closeMenu()
        break
      case '?':
        if (shortcutsOpen) {
          setShortcutsOpen(false)
          shortcutsTriggerRef.current?.focus({ preventScroll: true })
        } else {
          shortcutsTriggerRef.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null
          setMenu(undefined)
          setShortcutsOpen(true)
        }
        break
      case ' ':
      case 'k':
        toggle()
        cueControl('transport')
        break
      case 'j':
      case 'arrowleft':
        seek(media.position - 10)
        cueControl('seek')
        break
      case 'arrowright':
        seek(media.position + 10)
        cueControl('seek')
        break
      case 'l':
        seek(media.position + 30)
        cueControl('seek')
        break
      case 'pagedown':
      case 'pageup': {
        const step = key === 'pagedown' ? -1 : 1
        if (details.isPending) pendingChapterSteps.current.push(step)
        else stepChapters([step])
        cueControl('seek')
        break
      }
      case 'arrowup':
      case 'arrowdown':
        volume(media.volume + (key === 'arrowup' ? 0.05 : -0.05))
        cueControl('volume')
        break
      case 'm':
        mute()
        cueControl('volume')
        break
      case 'f':
        fullscreenToggle()
        break
      case 'c':
        if (tracksReady) toggleCaptions()
        else pendingCaptionToggle.current = !pendingCaptionToggle.current
        cueControl('captions')
        break
      default:
        return
    }
    event.preventDefault()
  }

  const artworkItem =
    details.data && details.data.Id === targetId
      ? toMediaItem(details.data)
      : item

  const stayInPlayback = () => {
    if (leaveDialogRef.current?.open) leaveDialogRef.current.close()
    setLeavePrompt(false)
    const resolve = leaveResolveRef.current
    leaveResolveRef.current = null
    resolve?.(false)
    const trigger = leaveTriggerRef.current
    leaveTriggerRef.current = null
    if (trigger?.isConnected) trigger.focus({ preventScroll: true })
  }
  const confirmLeaveAndStop = () => {
    if (leaveDialogRef.current?.open) leaveDialogRef.current.close()
    setLeavePrompt(false)
    const resolve = leaveResolveRef.current
    leaveResolveRef.current = null
    leaveTriggerRef.current = null
    close({ skipNavigate: true })
    resolve?.(true)
  }

  return (
    <>
      <PlayerShell
        title={target?.title ?? item.title}
        continueOpening={continueOpening}
        state={state}
        problem={player.problem}
        interrupted={player.hasFrame}
        showHeading={!statusVisible || showControls || waitStage > 0}
        onKeyDown={handleShortcut}
        onInteraction={(intent) => {
          if (intent === 'keyboard') keyboardNavigation.current = true
          if (intent === 'pointer') keyboardNavigation.current = false
          revealControls()
        }}
        onBackHover={holdControls}
        onClose={() => void close()}
        onRetry={player.retry}
        alternativeRecovery={
          lowerBitrate ? (
            <button
              type="button"
              className="glass-control player-recovery-option"
              onClick={() => player.recoverAtBitrate(lowerBitrate)}
            >
              {t('Passer à {rate} Mbit/s', {
                rate: lowerBitrate / 1_000_000,
              })}
            </button>
          ) : undefined
        }
        loading={
          <PlayerLoading
            wait={wait}
            bufferedAhead={playback ? localMedia.bufferedAhead : undefined}
            method={playback?.stream.method}
            onRetry={player.retry}
            lowerBitrate={lowerBitrate}
            onLowerQuality={
              lowerBitrate
                ? () => player.recoverAtBitrate(lowerBitrate)
                : undefined
            }
            onRestoreFocus={() =>
              videoRef.current?.focus({ preventScroll: true })
            }
          />
        }
        actions={
          <PlayerSessionActions
            casting={Boolean(devices.destination)}
            syncing={Boolean(sync.group)}
            disabled={!statusVisible}
            onCast={(trigger) => {
              setEditor(undefined)
              openMenu('devices', trigger)
              void devices.list()
            }}
            onSync={(trigger) => {
              setEditor(undefined)
              openMenu('sync', trigger)
              void sync.list()
            }}
          />
        }
      >
        <AnimatePresence>
          {offsetOpen && (
            <SubtitleOffset
              key={editor.opening}
              value={editor.draft}
              initial={editor.initial}
              service={services[editor.slot]}
              cues={captions.getCues[editor.slot]?.()}
              trackLabel={
                (editor.slot === 'primary' ? primaryTrack : secondaryTrack)
                  ?.DisplayTitle ?? t('Sous-titres')
              }
              video={videoRef.current}
              origin={playback?.stream.offset ?? 0}
              canReplay={caps[editor.slot].replay}
              onChange={(draft) =>
                setEditor((current) =>
                  current?.opening === editor.opening
                    ? { ...current, draft }
                    : current,
                )
              }
              onTracks={() => {
                closeOffset()
                setMenu('subtitles')
              }}
              onClose={closeOffset}
            />
          )}
        </AnimatePresence>
        <div
          ref={stageRef}
          className="player-stage"
          data-response={controlResponse}
          style={
            {
              '--primary-bitmap-tint': subtitleStyles.primary.customized
                ? `url(#${filterId}primary)`
                : 'none',
              '--secondary-bitmap-tint': subtitleStyles.secondary.customized
                ? `url(#${filterId}secondary)`
                : 'none',
            } as CSSProperties
          }
        >
          {(['primary', 'secondary'] as const).map((slot) => {
            const track = slot === 'primary' ? primaryTrack : secondaryTrack
            const { color, customized } = subtitleStyles[slot]
            if (!customized || !/pgs|dvd|vobsub/i.test(track?.Codec ?? ''))
              return null
            const channels = [1, 3, 5].map(
              (start) => parseInt(color.slice(start, start + 2), 16) / 255,
            )
            return (
              <svg
                key={slot}
                width="0"
                height="0"
                aria-hidden="true"
                style={{ position: 'absolute' }}
              >
                <filter id={filterId + slot} colorInterpolationFilters="sRGB">
                  <feColorMatrix type="saturate" values="0" />
                  <feComponentTransfer>
                    <feFuncR type="linear" slope={channels[0]} />
                    <feFuncG type="linear" slope={channels[1]} />
                    <feFuncB type="linear" slope={channels[2]} />
                  </feComponentTransfer>
                </filter>
              </svg>
            )
          })}
          <div className="player-video-frame">
            <video
              ref={videoRef}
              className="player-video"
              playsInline
              preload="auto"
              tabIndex={0}
              aria-label={t('Lecture de {title}', {
                title: target?.title ?? item.title,
              })}
              style={{ objectFit: fit }}
              onPointerDown={(event) => {
                videoPointerType.current = event.pointerType
                lastVideoPointerType.current = event.pointerType
              }}
              onClick={
                statusVisible
                  ? (event) => {
                      const pointerType =
                        (event.nativeEvent instanceof PointerEvent
                          ? event.nativeEvent.pointerType
                          : '') || videoPointerType.current
                      videoPointerType.current = ''
                      if (pointerType && pointerType !== 'mouse') {
                        const rect = event.currentTarget.getBoundingClientRect()
                        const relX =
                          rect.width > 0
                            ? (event.clientX - rect.left) / rect.width
                            : 0.5
                        const zone =
                          relX < 0.35
                            ? 'left'
                            : relX > 0.65
                              ? 'right'
                              : 'center'
                        const now = Date.now()
                        if (
                          lastTap.current &&
                          zone !== 'center' &&
                          lastTap.current.zone === zone &&
                          now - lastTap.current.time < 350
                        ) {
                          const wasVisible = lastTap.current.wasVisible
                          lastTap.current = null
                          if (wasVisible) {
                            revealControls()
                          } else {
                            clearTimeout(controlsTimer.current)
                            setControlsHovered(false)
                            setControlsVisible(false)
                          }
                          const delta = zone === 'right' ? 10 : -10
                          const targetTime = Math.max(
                            0,
                            media.duration > 0
                              ? Math.min(media.duration, media.position + delta)
                              : media.position + delta,
                          )
                          seek(targetTime)
                          cueControl('seek')
                          clearTimeout(tapSeekTimer.current)
                          setTapSeek({
                            direction: zone === 'right' ? 1 : -1,
                            key: now,
                          })
                          tapSeekTimer.current = setTimeout(
                            () => setTapSeek(undefined),
                            650,
                          )
                          return
                        }
                        lastTap.current = {
                          time: now,
                          zone,
                          wasVisible: controlsVisible,
                        }
                        if (controlsVisible) {
                          clearTimeout(controlsTimer.current)
                          setControlsHovered(false)
                          setControlsVisible(false)
                        } else {
                          revealControls()
                        }
                        return
                      }
                      lastTap.current = null
                      toggle()
                      cueControl('transport')
                      revealControls()
                    }
                  : undefined
              }
              onDoubleClick={(event) => {
                const pointerType =
                  (event.nativeEvent instanceof PointerEvent
                    ? event.nativeEvent.pointerType
                    : '') || lastVideoPointerType.current
                if (pointerType && pointerType !== 'mouse') return
                fullscreenToggle()
              }}
            />
          </div>
          <AnimatePresence>
            {tapSeek && (
              <motion.span
                key={tapSeek.key}
                className="player-tap-seek glass-panel"
                data-direction={tapSeek.direction > 0 ? 'forward' : 'backward'}
                aria-hidden="true"
                initial={{ opacity: 0, scale: reduced ? 1 : 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : duration.micro }}
              >
                {tapSeek.direction > 0 ? '+10 s' : '−10 s'}
              </motion.span>
            )}
          </AnimatePresence>
          <PlayerArtwork
            source={
              artworkItem?.backdrop ??
              artworkItem?.poster ??
              item.backdrop ??
              item.poster
            }
            session={session}
            visible={!devices.destination && (!player.hasFrame || audioOnly)}
            remote={!!devices.destination}
          />
          <PlayerCaptions
            layout={
              splitCaptions
                ? 'split'
                : primaryTrack && secondaryTrack
                  ? 'paired'
                  : 'single'
            }
            primary={captions.primary}
            secondary={captions.secondary}
            primaryLanguage={primaryTrack?.Language ?? undefined}
            secondaryLanguage={secondaryTrack?.Language ?? undefined}
            styles={subtitleStyles}
          />
          {state === 'ready' && media.paused && (
            <Tooltip>
              <motion.button
                type="button"
                className="player-big-play"
                aria-label={t('Démarrer la lecture')}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduced ? 0 : duration.micro }}
                onClick={toggle}
              >
                <Play fill="currentColor" />
              </motion.button>
            </Tooltip>
          )}
          {devices.destination && (
            <div className="player-remote-status">
              <p>
                {t('Diffusion sur {device}', {
                  device: devices.destination.label,
                })}
              </p>
            </div>
          )}
          <AnimatePresence initial={false}>
            {continueNext ? (
              <SegmentPrompt
                key="continue"
                label={t('Toujours là\u00A0? Continuer')}
                activate={() => {
                  watched.current = 0
                  open(continueNext)
                }}
              />
            ) : canShowUpNext && upNextSeconds !== null && next ? (
              <motion.aside
                key="up-next"
                className="player-up-next glass-panel"
                data-player-up-next=""
                aria-label={t('Lecture suivante')}
                initial={{ opacity: 0, y: reduced ? 0 : 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduced ? 0 : 8 }}
                transition={{
                  duration: reduced ? 0 : duration.micro,
                  ease: ease.out,
                }}
              >
                <p className="player-up-next-countdown">
                  {t(
                    next.kind === 'Épisode'
                      ? 'Épisode suivant dans {seconds} s'
                      : 'Titre suivant dans {seconds} s',
                    { seconds: upNextSeconds },
                  )}
                </p>
                <p className="player-up-next-title">{next.title}</p>
                <div className="player-up-next-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => open(next)}
                  >
                    {t('Lire maintenant')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      upNextCancelledRef.current = target?.id
                      setUpNextCancelledId(target?.id)
                      setUpNextSeconds(null)
                    }}
                  >
                    {t('Annuler')}
                  </Button>
                </div>
              </motion.aside>
            ) : statusVisible && player.ended && !autoNext && next ? (
              <SegmentPrompt
                key="next"
                label={t('Lire l’épisode suivant')}
                activate={() => open(next)}
              />
            ) : statusVisible && activeSegment?.Type ? (
              <SegmentPrompt
                key={activeSegment.Type}
                label={t(segmentLabels[activeSegment.Type]!)}
                activate={() =>
                  seek((activeSegment.EndTicks ?? 0) / ticksPerSecond)
                }
              />
            ) : null}
          </AnimatePresence>
          {statusVisible && (
            <motion.div
              initial={{ opacity: 0.6, y: reduced ? 0 : 10 }}
              animate={{
                opacity: showControls ? 1 : 0,
                y: reduced || showControls ? 0 : 14,
              }}
              transition={{
                duration: reduced
                  ? 0
                  : showControls
                    ? duration.micro
                    : duration.panel,
                ease: ease.out,
              }}
              className="player-controls-layer"
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') holdControls(true)
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') holdControls(false)
              }}
              data-visible={showControls}
              inert={!showControls}
            >
              <PlaybackControls
                visible={showControls}
                media={media}
                seekPosition={seekPosition}
                fullscreen={fullscreen}
                pip={pip}
                hasPrevious={Boolean(previous)}
                hasNext={Boolean(next)}
                hasChapters={chapters.length > 0}
                hasEpisodes={currentQueue.length > 1 && !sync.group}
                subtitles={Boolean(primaryTrack)}
                openPanel={
                  menu === 'subtitles' ||
                  menu === 'chapters' ||
                  menu === 'queue'
                    ? menu
                    : menu && menu !== 'devices' && menu !== 'sync'
                      ? 'settings'
                      : undefined
                }
                onToggle={toggle}
                onSeek={seek}
                onVolume={volume}
                onMute={mute}
                onPrevious={() => step(-1)}
                onNext={() => step(1)}
                onFullscreen={fullscreenToggle}
                onPip={
                  !devices.destination &&
                  document.pictureInPictureEnabled &&
                  video?.requestPictureInPicture
                    ? () => {
                        if (document.pictureInPictureElement)
                          void document.exitPictureInPicture().catch(() => {})
                        else
                          void video.requestPictureInPicture().catch(() => {})
                      }
                    : undefined
                }
                onSubtitles={
                  !devices.destination
                    ? (trigger) => toggleMenu('subtitles', trigger)
                    : undefined
                }
                onChapters={
                  chapters.length > 0
                    ? (trigger) => toggleMenu('chapters', trigger)
                    : undefined
                }
                onEpisodes={
                  currentQueue.length > 1 && !sync.group
                    ? (trigger) => toggleMenu('queue', trigger)
                    : undefined
                }
                onSettings={(trigger) => toggleMenu('settings', trigger)}
                onPreview={trickplay}
                loadPreview={api.previewImage}
                markers={chapterMarkers}
              />
            </motion.div>
          )}
          <AnimatePresence initial={false}>
            {menu && statusVisible && (
              <PlayerSettingsPanel
                menu={menu}
                title={
                  menu === 'subtitles' && audio.length > 0
                    ? t('Audio & sous-titres')
                    : undefined
                }
                anchor={currentMenuTrigger()}
                onBack={() => setMenu('settings')}
                onClose={closeMenu}
              >
                {menu === 'settings' && devices.destination && (
                  <div className="player-menu-actions">
                    <button type="button" onClick={() => setMenu('devices')}>
                      {t('Diffusion')}
                    </button>
                  </div>
                )}
                {menu === 'settings' && !devices.destination && (
                  <>
                    <label>
                      {t('Qualité')}
                      <Select
                        aria-label={t('Qualité')}
                        value={player.options.bitrate ?? 0}
                        onValueChange={(value) => {
                          const bitrate = Number(value)
                          player.replaceStream({
                            bitrate: bitrate || undefined,
                            forceTranscode: Boolean(
                              bitrate ||
                              player.options.audio != null ||
                              player.options.burnSubtitle,
                            ),
                            subtitle: primary,
                          })
                        }}
                      >
                        {qualities.map(([value, unit, rate]) => (
                          <option key={value} value={value}>
                            {unit === 'auto'
                              ? t('Automatique')
                              : unit === 'mbps'
                                ? t('{rate} Mbit/s', { rate })
                                : t('{rate} kbit/s', { rate })}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {playback && playback.stream.sources.length > 1 && (
                      <label>
                        {t('Version')}
                        <Select
                          aria-label={t('Version')}
                          value={source?.Id}
                          onValueChange={(value) => {
                            setSelectedSubtitle(undefined)
                            setSecondarySubtitle(undefined)
                            player.replaceStream({
                              sourceId: value,
                              audio: undefined,
                              subtitle: undefined,
                              burnSubtitle: false,
                              forceTranscode: Boolean(player.options.bitrate),
                            })
                          }}
                        >
                          {playback.stream.sources
                            .filter((version) => version.Id)
                            .map((version) => (
                              <option key={version.Id} value={version.Id!}>
                                {version.Name ?? version.Container}
                              </option>
                            ))}
                        </Select>
                      </label>
                    )}
                    <label>
                      {t('Vitesse')}
                      <Select
                        aria-label={t('Vitesse')}
                        value={media.rate}
                        onValueChange={(value) => {
                          if (videoRef.current)
                            videoRef.current.playbackRate = Number(value)
                        }}
                      >
                        {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}×
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      {t('Image')}
                      <Select
                        aria-label={t('Image')}
                        value={fit}
                        onValueChange={(value) => setFit(value as typeof fit)}
                      >
                        <option value="contain">{t('Originale')}</option>
                        <option value="cover">{t('Remplir')}</option>
                        <option value="fill">{t('Étirer')}</option>
                      </Select>
                    </label>
                    <label>
                      {t('Répéter')}
                      <Select
                        aria-label={t('Répéter')}
                        value={repeat}
                        onValueChange={(value) =>
                          setRepeat(value as typeof repeat)
                        }
                      >
                        <option value="RepeatNone">{t('Désactivé')}</option>
                        <option value="RepeatOne">{t('Titre actuel')}</option>
                        <option value="RepeatAll">{t('Toute la file')}</option>
                      </Select>
                    </label>
                    <Switch
                      label={t('Lecture automatique')}
                      checked={autoNext}
                      onCheckedChange={setAutoNext}
                      className="player-settings-switch"
                    />
                    <Switch
                      label={t('Confirmer après 3 épisodes')}
                      checked={askAfterEpisodes}
                      onCheckedChange={setAskAfterEpisodes}
                      className="player-settings-switch"
                    />
                    {currentQueue.length > 1 && (
                      <Switch
                        label={t('Lecture aléatoire')}
                        checked={shuffle}
                        onCheckedChange={setShuffle}
                        className="player-settings-switch"
                      />
                    )}
                    <Switch
                      label={t('Raccourcis clavier à une touche')}
                      description={t(
                        'Utiliser k, j, l, m, f et c pendant la lecture.',
                      )}
                      checked={singleKeyShortcuts}
                      onCheckedChange={setSingleKeyShortcuts}
                      className="player-settings-switch"
                    />
                    <div className="player-menu-actions">
                      {!devices.destination && (
                        <button
                          type="button"
                          onClick={() => setMenu('subtitles')}
                        >
                          {t(
                            audio.length > 0
                              ? 'Audio & sous-titres'
                              : 'Sous-titres',
                          )}
                        </button>
                      )}
                      {currentQueue.length > 1 && !sync.group && (
                        <button type="button" onClick={() => setMenu('queue')}>
                          {t('File de lecture')}
                        </button>
                      )}
                      {chapters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMenu('chapters')}
                        >
                          {t('Chapitres')}
                        </button>
                      )}
                      <button type="button" onClick={() => setMenu('trailers')}>
                        {t('Bandes-annonces')}
                      </button>
                      <button type="button" onClick={() => setMenu('stats')}>
                        {t('Statistiques')}
                      </button>
                      {audioOnly && (
                        <button type="button" onClick={() => setMenu('lyrics')}>
                          {t('Paroles')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMenu('sync')
                          void sync.list()
                        }}
                      >
                        SyncPlay
                      </button>
                      {!sync.group && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenu('devices')
                            void devices.list()
                          }}
                        >
                          {t('Diffusion')}
                        </button>
                      )}
                      {video && 'webkitShowPlaybackTargetPicker' in video && (
                        <button
                          type="button"
                          onClick={() =>
                            (
                              video as HTMLVideoElement & {
                                webkitShowPlaybackTargetPicker: () => void
                              }
                            ).webkitShowPlaybackTargetPicker()
                          }
                        >
                          AirPlay
                        </button>
                      )}
                    </div>
                  </>
                )}
                {menu === 'subtitles' && (
                  <>
                    {audio.length > 0 && (
                      <label>
                        {t('Audio')}
                        <Select
                          aria-label={t('Audio')}
                          optionIcon={(value) => {
                            const flag = languageFlag(
                              audio.find(
                                (track) => String(track.Index) === value,
                              )?.Language,
                            )
                            return flag ? (
                              <img
                                className="holly-select-flag"
                                src={flag}
                                alt=""
                                width={20}
                                height={15}
                              />
                            ) : null
                          }}
                          value={
                            player.options.audio ??
                            source?.DefaultAudioStreamIndex ??
                            audio[0].Index
                          }
                          onValueChange={(value) => audioSelect(Number(value))}
                        >
                          {audio.map((track) => (
                            <option key={track.Index} value={track.Index}>
                              {trackName(track, t)}
                            </option>
                          ))}
                        </Select>
                      </label>
                    )}
                    <label>
                      {t('Langue')}
                      {/* Rebuild the option registry when Jellyfin renumbers tracks. */}
                      <Select
                        key={subtitlesKey + ':primary'}
                        aria-label={t('Langue')}
                        optionIcon={(value) => {
                          const flag = languageFlag(
                            subtitles.find(
                              (track) => String(track.Index) === value,
                            )?.Language,
                          )
                          return flag ? (
                            <img
                              className="holly-select-flag"
                              src={flag}
                              alt=""
                              width={20}
                              height={15}
                            />
                          ) : null
                        }}
                        value={primary}
                        onValueChange={(value) => subtitle(Number(value))}
                      >
                        <option value={-1}>{t('Désactivés')}</option>
                        {subtitles.map((track) => (
                          <option key={track.Index} value={track.Index}>
                            {trackName(track, t)}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {primaryTrack && subtitles.length > 1 && (
                      <label>
                        {t('Deuxième piste')}
                        <Select
                          key={subtitlesKey + ':secondary'}
                          aria-label={t('Deuxième piste')}
                          optionIcon={(value) => {
                            const flag = languageFlag(
                              subtitles.find(
                                (track) => String(track.Index) === value,
                              )?.Language,
                            )
                            return flag ? (
                              <img
                                className="holly-select-flag"
                                src={flag}
                                alt=""
                                width={20}
                                height={15}
                              />
                            ) : null
                          }}
                          value={secondaryTrack?.Index ?? -1}
                          onValueChange={(value) => {
                            setSubtitleProblem('')
                            const index = Number(value)
                            setSecondarySubtitle(index)
                            if (tracksReady)
                              rememberSubtitles(
                                subtitlePreference(
                                  source.Id,
                                  primaryTrack,
                                  subtitles.find(
                                    (track) => track.Index === index,
                                  ),
                                ),
                              )
                          }}
                        >
                          <option value={-1}>{t('Désactivée')}</option>
                          {subtitles
                            .filter((track) => track.Index !== primary)
                            .map((track) => (
                              <option key={track.Index} value={track.Index}>
                                {trackName(track, t)}
                              </option>
                            ))}
                        </Select>
                      </label>
                    )}
                    <SubtitleSyncActions
                      primary={
                        primaryTrack && {
                          canAdjust: caps.primary.adjust,
                          loading: primaryTiming.loading,
                        }
                      }
                      secondary={
                        secondaryTrack && {
                          canAdjust: caps.secondary.adjust,
                          loading: secondaryTiming.loading,
                        }
                      }
                      onOpen={openSync}
                    />
                    {primaryTrack && !devices.destination && (
                      <SubtitleAppearance
                        styles={subtitleStyles}
                        hasSecondary={Boolean(secondaryTrack)}
                        burned={Boolean(
                          player.options.burnSubtitle ||
                          primaryTrack?.DeliveryMethod === 'Encode',
                        )}
                        onChange={(slot, style) => {
                          savePlaybackPreferences(userId, {
                            subtitleStyles: { [slot]: style },
                          })
                          if (tracksReady && preferredSubtitles === undefined)
                            rememberSubtitles(
                              subtitlePreference(
                                source.Id,
                                primaryTrack,
                                secondaryTrack,
                              ),
                            )
                          setSubtitleStyles((current) => ({
                            ...current,
                            [slot]: style,
                          }))
                        }}
                      />
                    )}
                    {subtitleProblem && (
                      <p role="alert">
                        {localizeText(
                          t,
                          subtitleProblem,
                          'Cette piste de sous-titres ne peut pas être affichée.',
                        )}
                      </p>
                    )}
                    {primary >= 0 &&
                      (subtitleProblem || player.options.burnSubtitle) && (
                        <button
                          type="button"
                          onClick={() => {
                            const burn = !player.options.burnSubtitle
                            setSubtitleProblem('')
                            player.replaceStream({
                              subtitle: primary,
                              burnSubtitle: burn,
                              forceTranscode:
                                burn ||
                                Boolean(
                                  player.options.audio != null ||
                                  player.options.bitrate,
                                ),
                            })
                          }}
                        >
                          {player.options.burnSubtitle
                            ? t('Afficher dans le navigateur')
                            : t('Incruster dans la vidéo')}
                        </button>
                      )}
                    {playback && !devices.destination && (
                      <PlayerSubtitleTools
                        key={`${playback.target.id}:${source?.Id}`}
                      >
                        <SubtitlePanel
                          session={session}
                          itemId={playback.target.id}
                          sourceId={source?.Id}
                          onChanged={reloadSubtitles}
                        />
                      </PlayerSubtitleTools>
                    )}
                  </>
                )}
                {menu === 'queue' &&
                  currentQueue.map((entry) => (
                    <button
                      className="player-menu-list"
                      type="button"
                      key={entry.id}
                      aria-current={entry.id === target?.id}
                      onClick={() => open(entry)}
                    >
                      {entry.title}
                    </button>
                  ))}
                {menu === 'chapters' &&
                  chapters.map((chapter, chapterIndex) => (
                    <button
                      className="player-menu-list"
                      type="button"
                      key={chapterIndex}
                      onClick={() => {
                        player.seek(
                          (chapter.StartPositionTicks ?? 0) / ticksPerSecond,
                        )
                        setMenu(undefined)
                      }}
                    >
                      {formatTime(
                        (chapter.StartPositionTicks ?? 0) / ticksPerSecond,
                      )}{' '}
                      ·{' '}
                      {chapter.Name ??
                        t('Chapitre {number}', { number: chapterIndex + 1 })}
                    </button>
                  ))}
                {menu === 'trailers' && (
                  <>
                    {trailers.isPending && <p>{t('Chargement…')}</p>}
                    {trailers.isError && (
                      <p>{t('Impossible de charger les bandes-annonces.')}</p>
                    )}
                    {trailers.data?.map((entry) => {
                      const preview = itemTarget(entry)
                      return (
                        preview && (
                          <button
                            className="player-menu-list"
                            type="button"
                            key={preview.id}
                            onClick={() => open(preview, 0)}
                          >
                            {preview.title}
                          </button>
                        )
                      )
                    })}
                    {details.data?.RemoteTrailers?.filter(
                      (entry) => entry.Url && /^https:\/\//i.test(entry.Url),
                    ).map((entry) => (
                      <a
                        className="player-menu-list"
                        key={entry.Url}
                        href={entry.Url!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {entry.Name ?? t('Bande-annonce')}
                      </a>
                    ))}
                    {!trailers.isPending &&
                      !trailers.isError &&
                      !trailers.data?.length &&
                      !details.data?.RemoteTrailers?.length && (
                        <p>{t('Aucune bande-annonce disponible.')}</p>
                      )}
                  </>
                )}
                {menu === 'sync' && (
                  <>
                    {sync.group ? (
                      <>
                        <p>
                          {sync.group.GroupName} ·{' '}
                          {t(
                            (sync.group.Participants?.length ?? 1) === 1
                              ? '{count} participant'
                              : '{count} participants',
                            { count: sync.group.Participants?.length ?? 1 },
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void (async () => {
                              const inviteUrl = `${window.location.origin}/app?play=${encodeURIComponent(target?.id ?? item.id)}&sync=${encodeURIComponent(sync.group?.GroupId ?? '')}`
                              clearTimeout(inviteTimerRef.current)
                              setInviteCopyFailed(false)
                              try {
                                if (!navigator.clipboard?.writeText)
                                  throw new Error('Clipboard unavailable')
                                await navigator.clipboard.writeText(inviteUrl)
                                setInviteCopied(true)
                                inviteTimerRef.current = setTimeout(
                                  () => setInviteCopied(false),
                                  2500,
                                )
                              } catch {
                                setInviteCopied(false)
                                setInviteCopyFailed(true)
                              }
                            })()
                          }
                        >
                          {t(inviteCopied ? 'Lien copié' : 'Copier le lien')}
                        </button>
                        {inviteCopyFailed && (
                          <p role="alert" className="player-error">
                            {t('Impossible de copier le lien.')}
                          </p>
                        )}
                        <button type="button" onClick={() => void sync.leave()}>
                          {t('Quitter le groupe')}
                        </button>
                      </>
                    ) : (
                      <>
                        <label>
                          {t('Nom du groupe')}
                          <TextInput
                            type="text"
                            value={groupName}
                            aria-invalid={Boolean(syncInputError)}
                            onChange={(event) => {
                              setGroupName(event.target.value)
                              if (syncInputError) setSyncInputError('')
                            }}
                          />
                        </label>
                        {syncInputError && (
                          <p role="alert" className="player-error">
                            {localizeText(
                              t,
                              syncInputError,
                              'Saisissez un nom de groupe.',
                            )}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!groupName.trim()) {
                              setSyncInputError('Saisissez un nom de groupe.')
                              return
                            }
                            setSyncInputError('')
                            void sync.create(groupName)
                          }}
                        >
                          {t('Créer un groupe')}
                        </button>
                        {sync.groups.some((group) => group.GroupId) ? (
                          sync.groups
                            .filter((group) => group.GroupId)
                            .map((group) => (
                              <button
                                className="player-menu-list"
                                type="button"
                                key={group.GroupId}
                                onClick={() => void sync.join(group.GroupId!)}
                              >
                                {group.GroupName}
                              </button>
                            ))
                        ) : (
                          <EmptyState
                            headingAs="h3"
                            className="player-menu-empty"
                            title={t('Aucun groupe SyncPlay actif.')}
                            description={t(
                              'Créez un groupe pour regarder ensemble ou actualisez la liste.',
                            )}
                          />
                        )}
                        <button type="button" onClick={() => void sync.list()}>
                          {t('Actualiser')}
                        </button>
                      </>
                    )}
                    {sync.error && (
                      <p role="alert" className="player-error">
                        {localizeText(
                          t,
                          sync.error,
                          'Impossible de synchroniser la lecture avec ce groupe.',
                        )}
                      </p>
                    )}
                  </>
                )}
                {menu === 'devices' && (
                  <>
                    {devices.destination ? (
                      <>
                        <p>{devices.destination.label}</p>
                        <button
                          type="button"
                          onClick={() => {
                            const resume = devices.target
                            const position = devices.status.position
                            void devices.disconnect().then(() => {
                              if (resume) open(resume, position)
                            })
                          }}
                        >
                          {t('Reprendre ici')}
                        </button>
                      </>
                    ) : (
                      <>
                        {devices.devices.map((device) => (
                          <button
                            className="player-menu-list"
                            type="button"
                            key={device.Id}
                            disabled={devices.pending || !target}
                            onClick={() =>
                              target &&
                              devices.connect(
                                device,
                                { ...target, start: media.position },
                                currentQueue,
                                player.close,
                              )
                            }
                          >
                            {device.DeviceName ?? device.Client}
                          </button>
                        ))}
                        {devices.canCast && (
                          <button
                            type="button"
                            disabled={devices.pending || !target}
                            onClick={() =>
                              target &&
                              videoRef.current &&
                              devices.cast(
                                videoRef.current,
                                { ...target, start: media.position },
                                player.close,
                              )
                            }
                          >
                            Google Cast
                          </button>
                        )}
                        {!devices.canCast && (
                          <p>
                            {t(
                              'Pour utiliser Chromecast, ouvrez HollyFilms depuis son adresse HTTPS accessible à votre téléviseur.',
                            )}
                          </p>
                        )}
                        {!devices.devices.length && (
                          <p>{t('Aucun autre appareil connecté.')}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => void devices.list()}
                        >
                          {t('Actualiser')}
                        </button>
                      </>
                    )}
                    {devices.error && (
                      <p role="alert">
                        {localizeText(
                          t,
                          devices.error,
                          'Impossible de communiquer avec l’appareil.',
                        )}
                      </p>
                    )}
                  </>
                )}
                {menu === 'stats' && playback && (
                  <dl className="player-stats">
                    <div>
                      <dt>{t('Lecture')}</dt>
                      <dd>
                        {
                          {
                            DirectPlay: t('Lecture directe'),
                            DirectStream: t('Remux'),
                            Transcode: t('Transcodage'),
                          }[playback.stream.method]
                        }
                      </dd>
                    </div>
                    <div>
                      <dt>{t('Flux')}</dt>
                      <dd>{playback.stream.hls ? 'HLS' : source?.Container}</dd>
                    </div>
                    <div>
                      <dt>{t('Résolution')}</dt>
                      <dd>
                        {video?.videoWidth} × {video?.videoHeight}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('Images perdues')}</dt>
                      <dd>
                        {formatNumber(
                          locale,
                          video?.getVideoPlaybackQuality?.()
                            .droppedVideoFrames ?? 0,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('Tampon')}</dt>
                      <dd>
                        {media.bufferedAhead != null
                          ? t('{value} s', {
                              value: formatDecimal(locale, media.bufferedAhead),
                            })
                          : '—'}
                      </dd>
                    </div>
                    {source?.Bitrate && (
                      <div>
                        <dt>{t('Débit source')}</dt>
                        <dd>
                          {t('{rate} Mbit/s', {
                            rate: formatDecimal(
                              locale,
                              source.Bitrate / 1_000_000,
                            ),
                          })}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
                {menu === 'lyrics' && (
                  <>
                    {lyrics.isPending && <p>{t('Chargement…')}</p>}
                    {(lyrics.isError || lyrics.data?.length === 0) && (
                      <p>{t('Paroles indisponibles.')}</p>
                    )}
                    {lyrics.data?.map((line, index) =>
                      line.Start != null ? (
                        <button
                          className="player-menu-list"
                          type="button"
                          key={index}
                          aria-current={index === currentLyric}
                          onClick={() => seek(line.Start! / ticksPerSecond)}
                        >
                          {line.Text}
                        </button>
                      ) : (
                        <p key={index}>{line.Text}</p>
                      ),
                    )}
                  </>
                )}
              </PlayerSettingsPanel>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {shortcutsOpen && (
              <motion.div
                ref={shortcutsDialogRef}
                className="player-shortcuts glass-panel"
                data-player-shortcuts=""
                role="dialog"
                aria-modal="true"
                aria-labelledby={shortcutsTitleId}
                tabIndex={-1}
                initial={{ opacity: 0, scale: reduced ? 1 : 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.98 }}
                transition={{
                  duration: reduced ? 0 : duration.micro,
                  ease: ease.out,
                }}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (
                    event.key === 'Escape' ||
                    (event.key === '?' &&
                      !event.nativeEvent.isComposing &&
                      !event.altKey &&
                      !event.ctrlKey &&
                      !event.metaKey)
                  ) {
                    event.preventDefault()
                    setShortcutsOpen(false)
                    const fallback = shortcutsTriggerRef.current?.isConnected
                      ? shortcutsTriggerRef.current
                      : videoRef.current
                    fallback?.focus({ preventScroll: true })
                  }
                }}
              >
                <header className="player-shortcuts-header">
                  <h2 id={shortcutsTitleId}>{t('Raccourcis clavier')}</h2>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="player-icon player-menu-close"
                    aria-label={t('Fermer')}
                    onClick={() => {
                      setShortcutsOpen(false)
                      shortcutsTriggerRef.current?.focus({
                        preventScroll: true,
                      })
                    }}
                  >
                    <X size={18} aria-hidden="true" />
                  </Button>
                </header>
                <dl className="player-shortcuts-list">
                  <div>
                    <dt>
                      <kbd>{t('Espace')}</kbd> / <kbd>K</kbd>
                    </dt>
                    <dd>{t('Lire / Pause')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>←</kbd> / <kbd>J</kbd>
                    </dt>
                    <dd>{t('Reculer de 10 secondes')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>→</kbd>
                    </dt>
                    <dd>{t('Avancer de 10 secondes')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>L</kbd>
                    </dt>
                    <dd>{t('Avancer de 30 secondes')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>↑</kbd> / <kbd>↓</kbd>
                    </dt>
                    <dd>{t('Volume')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>M</kbd>
                    </dt>
                    <dd>{t('Couper le son')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>C</kbd>
                    </dt>
                    <dd>{t('Sous-titres')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>F</kbd>
                    </dt>
                    <dd>{t('Plein écran')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>Page ↑</kbd> / <kbd>Page ↓</kbd>
                    </dt>
                    <dd>{t('Chapitre suivant / précédent')}</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>?</kbd>
                    </dt>
                    <dd>{t('Raccourcis clavier')}</dd>
                  </div>
                </dl>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </PlayerShell>
      {leavePrompt && (
        <dialog
          ref={leaveDialogRef}
          className="player-leave-dialog"
          aria-labelledby={leaveTitleId}
          aria-describedby={leaveDescId}
          onCancel={(event) => {
            event.preventDefault()
            event.stopPropagation()
            stayInPlayback()
          }}
        >
          <h3 id={leaveTitleId}>{t('Quitter la lecture en cours\u00A0?')}</h3>
          <p id={leaveDescId}>
            {t(
              'La lecture sera arrêtée et votre progression sera enregistrée.',
            )}
          </p>
          <div className="player-leave-actions">
            <Button autoFocus variant="secondary" onClick={stayInPlayback}>
              {t('Rester')}
            </Button>
            <Button variant="primary" onClick={confirmLeaveAndStop}>
              {t('Quitter la lecture')}
            </Button>
          </div>
        </dialog>
      )}
    </>
  )
}
