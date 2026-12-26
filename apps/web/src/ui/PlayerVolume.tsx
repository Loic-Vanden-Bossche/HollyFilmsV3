import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { motion } from 'motion/react'
import { duration, ease } from '../motion/tokens.ts'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { formatPercent } from '../i18n/messages.ts'
import { Tooltip } from './Tooltip.tsx'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import { Volume1, Volume2, VolumeX } from 'lucide-react'
import '../player.css'

const barCount = 20

export function PlayerVolume({
  value,
  muted,
  onChange,
  onMute,
}: {
  value: number
  muted: boolean
  onChange: (value: number) => void
  onMute: () => void
}) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const [sliderOpen, setSliderOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const [hover, setHover] = useState<number | 'wheel'>()
  const controlRef = useRef<HTMLDivElement>(null)
  const adjustRef = useRef<HTMLDivElement>(null)
  const muteButtonRef = useRef<HTMLButtonElement>(null)
  const lastPointerType = useRef('')
  useEffect(() => {
    if (!sliderOpen && !(focusWithin && !dismissed)) return
    const isPopover = () =>
      Boolean(
        adjustRef.current &&
        getComputedStyle(adjustRef.current).position === 'absolute',
      )
    const onPointerDown = (event: PointerEvent) => {
      if (!controlRef.current?.contains(event.target as Node)) {
        setSliderOpen(false)
        if (controlRef.current?.contains(document.activeElement))
          setDismissed(true)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (!isPopover()) {
        if (sliderOpen) setSliderOpen(false)
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setSliderOpen(false)
      setDismissed(true)
      muteButtonRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [sliderOpen, focusWithin, dismissed])
  const level = muted ? 0 : Math.max(0, Math.min(1, value))
  const preview = hover === 'wheel' ? Math.round(level * 100) : hover
  const changeVolume = useEffectEvent(onChange)
  useEffect(() => {
    const adjust = adjustRef.current!
    // Accumulate successive notches even before the next media volumechange.
    let percent = Math.round(level * 100)
    function onWheel(event: WheelEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)
      )
        return
      event.preventDefault()
      setHover('wheel')
      const next = Math.max(
        0,
        Math.min(100, percent - Math.sign(event.deltaY) * 5),
      )
      if (next === percent) return
      percent = next
      changeVolume(next / 100)
    }
    adjust.addEventListener('wheel', onWheel, { passive: false })
    return () => adjust.removeEventListener('wheel', onWheel)
  }, [level])

  const litBars = Math.ceil(
    (preview === undefined ? level : preview / 100) * barCount,
  )
  const previewBar = preview === undefined ? -1 : Math.max(0, litBars - 1)

  function previewVolume(event: ReactPointerEvent<HTMLInputElement>) {
    if (event.pointerType !== 'mouse') return setHover(undefined)
    const { left, width } = event.currentTarget.getBoundingClientRect()
    if (!width) return
    const fraction = Math.max(0, Math.min(1, (event.clientX - left) / width))
    setHover(Math.round(fraction * 100))
  }
  const clearPreview = () => setHover(undefined)
  const Icon = level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2
  return (
    <div
      ref={controlRef}
      className="player-volume-control"
      role="group"
      data-open={sliderOpen}
      data-dismissed={dismissed || undefined}
      data-motion={reduced ? 'reduced' : 'full'}
      aria-label={t('Volume audio')}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocusWithin(false)
          setDismissed(false)
          setSliderOpen(false)
        }
      }}
    >
      <Tooltip
        disabled={sliderOpen || dismissed}
        content={
          <>
            {muted ? t('Rétablir le son') : t('Couper le son')}{' '}
            <kbd className="player-tooltip-kbd">M</kbd>
          </>
        }
      >
        <button
          ref={muteButtonRef}
          type="button"
          className="player-icon"
          aria-label={muted ? t('Rétablir le son') : t('Couper le son')}
          aria-pressed={muted}
          onPointerDown={(event) => {
            lastPointerType.current = event.pointerType
          }}
          onClick={(event) => {
            const pointerType =
              (event.nativeEvent instanceof PointerEvent
                ? event.nativeEvent.pointerType
                : '') || lastPointerType.current
            lastPointerType.current = ''
            const isPopover =
              adjustRef.current &&
              getComputedStyle(adjustRef.current).position === 'absolute'
            if (
              pointerType &&
              pointerType !== 'mouse' &&
              isPopover &&
              !sliderOpen
            ) {
              setDismissed(false)
              setSliderOpen(true)
              return
            }
            onMute()
          }}
        >
          <Icon />
        </button>
      </Tooltip>
      <div ref={adjustRef} className="player-volume-adjust">
        <div className="player-volume-meter" aria-hidden="true">
          {Array.from({ length: barCount }, (_, index) => (
            <span
              key={index}
              style={{ height: index === previewBar ? 22 : 4 + index * 0.7 }}
              data-lit={index < litBars}
              data-target={index === previewBar || undefined}
            />
          ))}
          {preview !== undefined && (
            <motion.div
              className="player-volume-preview"
              style={{ left: `${preview}%` }}
              initial={reduced ? false : { opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduced ? 0 : duration.press,
                ease: ease.out,
              }}
            >
              {formatPercent(locale, preview / 100)}
            </motion.div>
          )}
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={level}
          aria-label={t('Volume')}
          aria-valuetext={formatPercent(locale, level)}
          onPointerEnter={previewVolume}
          onPointerDown={previewVolume}
          onPointerMove={previewVolume}
          onPointerLeave={clearPreview}
          onPointerCancel={clearPreview}
          onKeyDown={clearPreview}
          onBlur={clearPreview}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
      </div>
      <output className="player-volume-value" aria-hidden="true">
        {formatPercent(locale, level)}
      </output>
    </div>
  )
}
