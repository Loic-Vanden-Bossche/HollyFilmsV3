import { useI18n } from '../i18n/I18nProvider.tsx'
import { Tooltip } from './Tooltip.tsx'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react'
import {
  Captions,
  ListMusic,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Settings2,
  SkipBack,
  SkipForward,
} from 'lucide-react'

import { usePerformanceReducedMotion as useReducedMotion } from '../performance/PerformanceProvider.tsx'
import { duration, ease, spring } from '../motion/tokens.ts'
import { formatTime } from '../playback/format-time.ts'
import { PlayerVolume } from './PlayerVolume.tsx'
import { PlayerLoadingSpinner } from './PlayerLoading.tsx'
import '../player.css'

import type { TimelinePreview } from '../playback/timeline-preview.ts'
import {
  useTimelineImage,
  type PreviewImageLoader,
} from '../playback/use-timeline-image.ts'

function SeekStepIcon({ seconds }: { seconds: -10 | 30 }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path
        d="M15 1.5 11.5 5 15 8.5 M11.5 5H14a10.5 10.5 0 1 1-9.09 5.25"
        transform={seconds > 0 ? 'translate(28 0) scale(-1 1)' : undefined}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="14" y="19.5" textAnchor="middle" fill="currentColor">
        {Math.abs(seconds)}
      </text>
    </svg>
  )
}

export function PlayerControls({
  media,
  visible = true,
  seekPosition,
  fullscreen,
  pip,
  hasPrevious,
  hasNext,
  hasChapters = false,
  hasEpisodes = false,
  subtitles,
  openPanel,
  markers = [],
  onToggle,
  onSeek,
  onVolume,
  onMute,
  onPrevious,
  onNext,
  onFullscreen,
  onPip,
  onSubtitles,
  onChapters,
  onEpisodes,
  onSettings,
  onPreview,
  loadPreview,
}: {
  visible?: boolean
  media: {
    position: number
    seeking?: boolean
    duration: number
    buffered: number
    bufferedAhead?: number
    paused: boolean
    muted: boolean
    volume: number
  }
  fullscreen: boolean
  seekPosition?: number
  pip: boolean
  hasPrevious: boolean
  hasNext: boolean
  hasChapters?: boolean
  hasEpisodes?: boolean
  subtitles: boolean
  markers?: { position: number; label: string }[]
  onToggle: () => void
  onSeek: (position: number) => void
  onVolume: (volume: number) => void
  onMute: () => void
  onPrevious: () => void
  onNext: () => void
  onFullscreen: () => void
  onPip?: () => void
  openPanel?: 'settings' | 'subtitles' | 'chapters' | 'queue'
  onSubtitles?: (trigger: HTMLButtonElement) => void
  onChapters?: (trigger: HTMLButtonElement) => void
  onEpisodes?: (trigger: HTMLButtonElement) => void
  onSettings: (trigger: HTMLButtonElement) => void
  onPreview?: (position: number) => TimelinePreview | undefined
  loadPreview?: PreviewImageLoader
}) {
  const { t } = useI18n()
  const reduced = useReducedMotion()

  return (
    <div className="player-controls" data-motion={reduced ? 'reduced' : 'full'}>
      <PlayerTimeline
        visible={visible}
        media={media}
        seekPosition={seekPosition}
        markers={markers}
        onSeek={onSeek}
        onPreview={onPreview}
        loadPreview={loadPreview}
      />
      <div className="player-controls-row">
        {hasPrevious && (
          <Tooltip>
            <button
              type="button"
              className="player-icon"
              aria-label={t('Précédent')}
              onClick={onPrevious}
            >
              <SkipBack />
            </button>
          </Tooltip>
        )}
        <Tooltip
          content={
            <>
              {t('Reculer de 10 secondes')}{' '}
              <kbd className="player-tooltip-kbd">J</kbd>
            </>
          }
        >
          <button
            type="button"
            className="player-icon player-seek-step"
            aria-label={t('Reculer de 10 secondes')}
            onClick={() => onSeek(Math.max(0, media.position - 10))}
          >
            <SeekStepIcon seconds={-10} />
          </button>
        </Tooltip>
        <Tooltip
          content={
            <>
              {media.paused ? t('Lire') : t('Pause')}{' '}
              <kbd className="player-tooltip-kbd">K</kbd>
            </>
          }
        >
          <button
            type="button"
            className="player-icon player-toggle"
            aria-label={media.paused ? t('Lire') : t('Pause')}
            onClick={onToggle}
          >
            <span
              className="player-transport-glyph"
              data-paused={media.paused}
              aria-hidden="true"
            >
              <Play fill="currentColor" />
              <Pause fill="currentColor" />
            </span>
          </button>
        </Tooltip>
        <Tooltip
          content={
            <>
              {t('Avancer de 30 secondes')}{' '}
              <kbd className="player-tooltip-kbd">L</kbd>
            </>
          }
        >
          <button
            type="button"
            className="player-icon player-seek-step"
            aria-label={t('Avancer de 30 secondes')}
            onClick={() =>
              onSeek(Math.min(media.duration, media.position + 30))
            }
          >
            <SeekStepIcon seconds={30} />
          </button>
        </Tooltip>
        {hasNext && (
          <Tooltip>
            <button
              type="button"
              className="player-icon"
              aria-label={t('Suivant')}
              onClick={onNext}
            >
              <SkipForward />
            </button>
          </Tooltip>
        )}
        <span className="player-clock">
          {formatTime(media.position)}{' '}
          <span>/ {formatTime(media.duration)}</span>
        </span>
        <div className="player-controls-spacer" />
        <div>
          <PlayerVolume
            value={media.volume}
            muted={media.muted}
            onChange={onVolume}
            onMute={onMute}
          />
        </div>
        {hasChapters && onChapters && (
          <Tooltip content={t('Chapitres')}>
            <button
              type="button"
              className="player-icon"
              aria-label={t('Chapitres')}
              data-player-menu-trigger="chapters"
              aria-expanded={openPanel === 'chapters'}
              onClick={(event) => onChapters(event.currentTarget)}
            >
              <ListVideo />
            </button>
          </Tooltip>
        )}
        {hasEpisodes && onEpisodes && (
          <Tooltip content={t('File de lecture')}>
            <button
              type="button"
              className="player-icon"
              aria-label={t('File de lecture')}
              data-player-menu-trigger="queue"
              aria-expanded={openPanel === 'queue'}
              onClick={(event) => onEpisodes(event.currentTarget)}
            >
              <ListMusic />
            </button>
          </Tooltip>
        )}
        {onSubtitles && (
          <Tooltip
            content={
              <>
                {t('Sous-titres')} <kbd className="player-tooltip-kbd">C</kbd>
              </>
            }
          >
            <button
              type="button"
              className="player-icon"
              data-subtitles-trigger
              data-player-menu-trigger="subtitles"
              aria-label={t('Sous-titres')}
              data-subtitles-active={subtitles || undefined}
              aria-expanded={openPanel === 'subtitles'}
              onClick={(event) => onSubtitles(event.currentTarget)}
            >
              <Captions />
            </button>
          </Tooltip>
        )}
        <Tooltip>
          <button
            type="button"
            className="player-icon"
            aria-label={t('Paramètres de lecture')}
            data-player-menu-trigger="settings"
            aria-expanded={openPanel === 'settings'}
            onClick={(event) => onSettings(event.currentTarget)}
          >
            <Settings2 />
          </button>
        </Tooltip>
        {onPip && (
          <Tooltip>
            <button
              type="button"
              className="player-icon player-pip"
              aria-label={
                pip ? t('Quitter l’incrustation') : t('Incrustation vidéo')
              }
              aria-pressed={pip}
              onClick={onPip}
            >
              <PictureInPicture2 />
            </button>
          </Tooltip>
        )}
        <Tooltip
          content={
            <>
              {fullscreen ? t('Quitter le plein écran') : t('Plein écran')}{' '}
              <kbd className="player-tooltip-kbd">F</kbd>
            </>
          }
        >
          <button
            type="button"
            className="player-icon"
            aria-label={
              fullscreen ? t('Quitter le plein écran') : t('Plein écran')
            }
            aria-pressed={fullscreen}
            onClick={onFullscreen}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

// Pointer previews only re-render the timeline, not every playback control.
function PlayerTimeline({
  media,
  visible = true,
  seekPosition,
  markers = [],
  onSeek,
  onPreview,
  loadPreview,
}: Pick<
  Parameters<typeof PlayerControls>[0],
  | 'media'
  | 'visible'
  | 'seekPosition'
  | 'markers'
  | 'onSeek'
  | 'onPreview'
  | 'loadPreview'
>) {
  const { t } = useI18n()
  const reduced = useReducedMotion()
  const [hover, setHover] = useState(false)
  const [scrubbing, setScrubbing] = useState(false)
  const showPlayhead =
    hover || media.seeking || seekPosition !== undefined || scrubbing
  const [previewKey, setPreviewKey] = useState('')
  const [previewLabel, setPreviewLabel] = useState('')
  const previewPosition = useMotionValue(0)
  const [loadedImage, setLoadedImage] = useState('')
  const [failedImage, setFailedImage] = useState('')
  const previewX = useSpring(0, { stiffness: 650, damping: 48, mass: 0.45 })
  const progress = media.duration
    ? Math.max(0, Math.min(1, media.position / media.duration))
    : 0
  const displayedProgress = useSpring(progress, spring.scrub)
  const playhead = useTransform(
    displayedProgress,
    (value) => `${Math.max(0, Math.min(1, value)) * 100}%`,
  )
  const pointerStart = useRef<number | undefined>(undefined)
  const dragging = useRef(false)
  const pointerActive = useRef(false)
  const scrubValueRef = useRef<number | undefined>(undefined)
  const moveFrame = useRef(0)
  const pendingPointer = useRef<
    { clientX: number; dragging: boolean } | undefined
  >(undefined)
  const input = useRef<HTMLInputElement>(null)
  const bounds = useRef<DOMRect | undefined>(undefined)
  const latestSeek = useRef(onSeek)
  const latestMedia = useRef(media)
  useLayoutEffect(() => {
    latestSeek.current = onSeek
    latestMedia.current = media
  })

  const syncValue = Math.min(media.duration || 1, media.position)
  useLayoutEffect(() => {
    if (pointerActive.current || !input.current) return
    input.current.value = String(syncValue)
  }, [syncValue, media.duration])

  const commitScrub = useCallback(
    (pointerType?: string) => {
      if (!pointerActive.current) return
      cancelAnimationFrame(moveFrame.current)
      moveFrame.current = 0
      pendingPointer.current = undefined
      pointerActive.current = false
      pointerStart.current = undefined
      dragging.current = false
      const next =
        scrubValueRef.current ??
        (input.current ? Number(input.current.value) : undefined)
      scrubValueRef.current = undefined
      setScrubbing(false)
      if (pointerType && pointerType !== 'mouse') setHover(false)
      if (next !== undefined && Number.isFinite(next)) {
        const durationSeconds = latestMedia.current.duration
        if (durationSeconds > 0) {
          displayedProgress.jump(
            Math.max(0, Math.min(1, next / durationSeconds)),
          )
        }
        latestSeek.current(next)
      }
    },
    [displayedProgress],
  )

  const cancelScrub = useCallback(() => {
    cancelAnimationFrame(moveFrame.current)
    moveFrame.current = 0
    pendingPointer.current = undefined
    pointerActive.current = false
    pointerStart.current = undefined
    dragging.current = false
    scrubValueRef.current = undefined
    setScrubbing(false)
    setHover(false)
    const { position, duration: durationSeconds } = latestMedia.current
    if (input.current)
      input.current.value = String(Math.min(durationSeconds || 1, position))
    displayedProgress.jump(
      durationSeconds
        ? Math.max(0, Math.min(1, position / durationSeconds))
        : 0,
    )
  }, [displayedProgress])

  useEffect(() => {
    const invalidate = () => {
      bounds.current = undefined
    }
    const onWindowUp = (event: PointerEvent) => commitScrub(event.pointerType)
    const onWindowCancel = () => cancelScrub()
    const resize = new ResizeObserver(invalidate)
    if (input.current) resize.observe(input.current)
    window.addEventListener('scroll', invalidate, {
      passive: true,
      capture: true,
    })
    window.addEventListener('resize', invalidate)
    window.addEventListener('pointerup', onWindowUp)
    window.addEventListener('pointercancel', onWindowCancel)
    return () => {
      cancelAnimationFrame(moveFrame.current)
      resize.disconnect()
      window.removeEventListener('scroll', invalidate, true)
      window.removeEventListener('resize', invalidate)
      window.removeEventListener('pointerup', onWindowUp)
      window.removeEventListener('pointercancel', onWindowCancel)
    }
  }, [commitScrub, cancelScrub])
  const measure = (node: HTMLInputElement) =>
    (bounds.current ??= node.getBoundingClientRect())
  const wasVisible = useRef(visible)
  useLayoutEffect(() => {
    if (pointerActive.current) return
    if (
      !visible ||
      !wasVisible.current ||
      reduced ||
      dragging.current ||
      media.seeking ||
      seekPosition !== undefined
    )
      displayedProgress.jump(progress)
    else displayedProgress.set(progress)
    wasVisible.current = visible
  }, [
    progress,
    visible,
    reduced,
    displayedProgress,
    media.seeking,
    seekPosition,
  ])
  const preview = previewKey ? onPreview?.(previewPosition.get()) : undefined
  const image = useTimelineImage(preview?.url, loadPreview)
  const hasImage = Boolean(
    preview && !image?.error && failedImage !== image?.url,
  )
  const showPreview = (position: number) => {
    previewPosition.set(position)
    const next = onPreview?.(position)
    const label =
      next?.label ??
      markers.findLast((marker) => marker.position <= position)?.label ??
      ''
    // React only updates when the sprite or chapter label changes. Position and
    // time follow the pointer through Motion values without rendering all controls.
    const key = JSON.stringify(next ?? null)
    setPreviewKey(key)
    setPreviewLabel(label)
    setHover(true)
  }

  const uniqueMarkerLabels = Array.from(
    new Set(markers.map((marker) => marker.label).filter(Boolean)),
  )
  const stackedLabels =
    uniqueMarkerLabels.length > 0 && uniqueMarkerLabels.length <= 24
      ? uniqueMarkerLabels
      : null
  const showStackedLabels =
    stackedLabels !== null &&
    (!previewLabel || stackedLabels.includes(previewLabel))

  return (
    <div className="player-timeline">
      <AnimatePresence>
        {hover && seekPosition === undefined && media.duration > 0 && (
          <motion.div
            className="player-preview-anchor"
            style={{ x: previewX }}
            initial={{ opacity: 0, y: reduced ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 5 }}
            transition={{
              duration: reduced ? 0 : duration.press,
              ease: ease.out,
            }}
          >
            <div className="player-preview" data-compact={!hasImage}>
              {hasImage && preview && (
                <div
                  className="player-preview-image"
                  style={{ width: preview.width, height: preview.height }}
                >
                  <motion.img
                    src={image?.url}
                    alt={t('Aperçu de la position de lecture')}
                    onLoad={() => setLoadedImage(image?.url ?? '')}
                    onError={() => setFailedImage(image?.url ?? '')}
                    initial={false}
                    animate={{
                      opacity: image?.url && loadedImage === image.url ? 1 : 0,
                    }}
                    transition={{
                      duration: reduced ? 0 : duration.press,
                      ease: ease.out,
                    }}
                    style={{
                      width: preview.sheetWidth,
                      height: preview.sheetHeight,
                      transform: `translate3d(${-preview.x}px, ${-preview.y}px, 0)`,
                    }}
                  />
                  <span
                    className="player-preview-placeholder"
                    aria-hidden="true"
                    style={{
                      opacity: !image?.url || loadedImage !== image.url ? 1 : 0,
                    }}
                  >
                    {t('Chargement de l’aperçu…')}
                  </span>
                </div>
              )}
              {showStackedLabels ? (
                <span
                  className="player-preview-label-stack"
                  aria-hidden={!previewLabel || undefined}
                >
                  {stackedLabels.map((label) => (
                    <span
                      key={label}
                      className="player-preview-label"
                      aria-hidden={label !== previewLabel || undefined}
                      style={{ opacity: label === previewLabel ? 1 : 0 }}
                    >
                      {label}
                    </span>
                  ))}
                </span>
              ) : (
                previewLabel && (
                  <span className="player-preview-label">{previewLabel}</span>
                )
              )}
              <PreviewTimecode position={previewPosition} reduced={reduced} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {seekPosition !== undefined && (
        <span
          className="player-seek-status"
          aria-hidden="true"
          style={{
            left: `clamp(min(50%, 6rem), ${
              media.duration
                ? Math.max(
                    0,
                    Math.min(
                      1,
                      (seekPosition ?? media.position) / media.duration,
                    ),
                  ) * 100
                : 0
            }%, max(50%, calc(100% - 6rem)))`,
          }}
        >
          <PlayerLoadingSpinner />
          {t('Recherche à {time}…', { time: formatTime(seekPosition) })}
        </span>
      )}
      <motion.div
        className="player-timeline-track"
        aria-hidden="true"
        animate={{ scaleY: hover && !reduced ? 1.5 : 1 }}
        transition={{ ...spring.control }}
      >
        <div
          className="player-buffered"
          style={{
            width:
              Math.min(
                100,
                media.duration
                  ? ((media.bufferedAhead != null
                      ? media.position + media.bufferedAhead
                      : media.buffered) /
                      media.duration) *
                      100
                  : 0,
              ) + '%',
          }}
        />
        <motion.div
          className="player-elapsed"
          style={{ scaleX: displayedProgress }}
        />
        {media.duration > 0 &&
          markers
            .filter(
              (marker) =>
                marker.position > 0 && marker.position < media.duration,
            )
            .map((marker) => (
              <span
                key={marker.label + marker.position}
                className="player-marker"
                title={marker.label}
                style={{
                  left: (marker.position / media.duration) * 100 + '%',
                }}
              />
            ))}
      </motion.div>
      <motion.div
        className="player-playhead-track"
        aria-hidden="true"
        style={{ x: playhead }}
      >
        <motion.span
          className="player-playhead"
          initial={false}
          animate={{
            opacity: showPlayhead ? 1 : 0,
            scale: reduced || showPlayhead ? 1 : 0.6,
          }}
          transition={{ duration: reduced ? 0 : duration.micro }}
        />
      </motion.div>
      <input
        ref={input}
        type="range"
        aria-label={t('Position de lecture')}
        aria-valuetext={formatTime(media.position)}
        min={0}
        max={media.duration || 1}
        step={0.1}
        disabled={!media.duration}
        defaultValue={syncValue}
        onPointerDown={(event) => {
          pointerActive.current = true
          pointerStart.current = event.clientX
          dragging.current = false
          setScrubbing(true)
          const rect = measure(event.currentTarget)
          if (rect.width > 0 && media.duration > 0) {
            const fraction = Math.max(
              0,
              Math.min(1, (event.clientX - rect.left) / rect.width),
            )
            const initialPos = fraction * media.duration
            scrubValueRef.current = initialPos
            displayedProgress.jump(fraction)
          }
        }}
        onPointerUp={(event) => commitScrub(event.pointerType)}
        onPointerCancel={() => cancelScrub()}
        onChange={(event) => {
          const position = Number(event.currentTarget.value)
          const fraction = media.duration
            ? Math.max(0, Math.min(1, position / media.duration))
            : 0
          if (pointerActive.current) {
            scrubValueRef.current = position
            displayedProgress.jump(fraction)
            if (moveFrame.current) return
          } else {
            onSeek(position)
          }
          const width = measure(event.currentTarget).width
          const half = (onPreview?.(position)?.width ?? 150) / 2 + 6
          previewX.jump(
            Math.max(half, Math.min(width - half, fraction * width)),
          )
          showPreview(position)
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' && !pointerActive.current) return
          if (
            pointerStart.current != null &&
            Math.abs(event.clientX - pointerStart.current) > 3
          )
            dragging.current = true
          pendingPointer.current = {
            clientX: event.clientX,
            dragging: dragging.current,
          }
          if (moveFrame.current) return
          const target = event.currentTarget
          moveFrame.current = requestAnimationFrame(() => {
            moveFrame.current = 0
            const pending = pendingPointer.current
            if (!pending || !target.isConnected) return
            const rect = measure(target)
            if (rect.width <= 0) return
            const fraction = Math.max(
              0,
              Math.min(1, (pending.clientX - rect.left) / rect.width),
            )
            const nextPreview = onPreview?.(fraction * media.duration)
            const half = (nextPreview?.width ?? 150) / 2 + 6
            const x = Math.max(
              half,
              Math.min(rect.width - half, fraction * rect.width),
            )
            if (reduced || pending.dragging || !hover) previewX.jump(x)
            else previewX.set(x)
            showPreview(fraction * media.duration)
          })
        }}
        onPointerLeave={() => {
          cancelAnimationFrame(moveFrame.current)
          moveFrame.current = 0
          pendingPointer.current = undefined
          if (!pointerActive.current) setHover(false)
        }}
        onFocus={(event) => {
          const current = scrubValueRef.current ?? media.position
          const fraction = media.duration ? current / media.duration : 0
          const width = measure(event.currentTarget).width
          const half = (onPreview?.(current)?.width ?? 150) / 2 + 6
          previewX.jump(
            Math.max(half, Math.min(width - half, fraction * width)),
          )
          showPreview(current)
        }}
        onBlur={() => {
          cancelAnimationFrame(moveFrame.current)
          moveFrame.current = 0
          pendingPointer.current = undefined
          setHover(false)
        }}
      />
    </div>
  )
}

function PreviewTimecode({
  position,
  reduced,
}: {
  position: MotionValue<number>
  reduced: boolean
}) {
  const [shape, setShape] = useState(() =>
    formatTime(position.get()).replace(/\d/g, '0'),
  )
  const textRef = useRef<HTMLSpanElement>(null)
  const digitsRef = useRef<(HTMLSpanElement | null)[]>([])
  const lastFormatted = useRef('')

  useLayoutEffect(() => {
    const apply = (value: number) => {
      const formatted = formatTime(value)
      if (formatted === lastFormatted.current) return
      if (textRef.current) textRef.current.textContent = formatted
      const nextShape = formatted.replace(/\d/g, '0')
      if (nextShape !== shape) {
        lastFormatted.current = ''
        setShape(nextShape)
        return
      }
      lastFormatted.current = formatted
      let digitIdx = 0
      for (let i = 0; i < formatted.length; i++) {
        const ch = formatted[i]
        if (ch >= '0' && ch <= '9') {
          const node = digitsRef.current[digitIdx++]
          if (node) node.style.setProperty('--digit', ch)
        }
      }
    }
    apply(position.get())
    return position.on('change', apply)
  }, [position, shape])

  const tokens = Array.from(shape).reduce<
    ({ kind: 'colon' } | { kind: 'digit'; slot: number })[]
  >((acc, ch) => {
    if (ch === ':') {
      acc.push({ kind: 'colon' })
    } else {
      const slot = acc.filter((item) => item.kind === 'digit').length
      acc.push({ kind: 'digit', slot })
    }
    return acc
  }, [])

  return (
    <span className="player-preview-time" data-reduced={reduced || undefined}>
      <span ref={textRef} style={{ display: 'none' }}>
        {formatTime(position.get())}
      </span>
      {tokens.map((token, index) => {
        if (token.kind === 'colon') {
          return (
            <span
              key={`c-${index}`}
              className="player-preview-colon"
              aria-hidden="true"
            />
          )
        }
        return (
          <span
            key={`d-${index}`}
            ref={(node) => {
              digitsRef.current[token.slot] = node
            }}
            className="player-preview-digit"
            aria-hidden="true"
          />
        )
      })}
    </span>
  )
}
