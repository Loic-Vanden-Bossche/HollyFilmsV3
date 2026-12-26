// Story-only React Bits showcase components split out of Effects.tsx so dead CSS/JS is excluded from production bundles.
import {
  Children,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react'
import { useI18n } from '../../i18n/I18nProvider.tsx'
import { formatPercent } from '../../i18n/messages.ts'
import { cinemaMotion, useEffectActivity, useMotionPolicy } from './policy.ts'
import { distance, duration, staggerDelay } from '../../motion/tokens.ts'
import './showcase-effects.css'

function useCachedBounds(ref: RefObject<HTMLElement | null>) {
  const bounds = useRef<DOMRect | undefined>(undefined)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const invalidate = () => {
      bounds.current = undefined
    }
    const resize = new ResizeObserver(invalidate)
    resize.observe(node)
    window.addEventListener('scroll', invalidate, {
      passive: true,
      capture: true,
    })
    window.addEventListener('resize', invalidate)
    return () => {
      resize.disconnect()
      window.removeEventListener('scroll', invalidate, true)
      window.removeEventListener('resize', invalidate)
    }
  }, [ref])
  return (node: HTMLElement) =>
    (bounds.current ??= node.getBoundingClientRect())
}

export function GradualBlur({
  position = 'bottom',
  size = '90px',
  strength = 10,
}: {
  position?: 'top' | 'bottom' | 'left' | 'right'
  size?: string
  strength?: number
}) {
  const vertical = position === 'top' || position === 'bottom'
  return (
    <div
      className="rb-gradual-blur"
      aria-hidden="true"
      style={{
        [position]: 0,
        ...(vertical
          ? { left: 0, right: 0, height: size }
          : { top: 0, bottom: 0, width: size }),
      }}
    >
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          style={{
            backdropFilter: `blur(${(strength * (2 ** (i + 1) - 1)) / 15}px)`,
            maskImage: `linear-gradient(to ${position}, transparent ${i * 25}%, black ${(i + 1) * 25}%)`,
          }}
        />
      ))}
    </div>
  )
}

export function AnimatedContent({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode
  className?: string
  delay?: number
}) {
  const { ref, reduced, running } = useEffectActivity()
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={reduced ? false : { opacity: 0.5, y: distance.panel }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '40px' }}
      transition={{
        duration: reduced ? 0 : running ? duration.scene : duration.press,
        delay: running ? delay : 0,
        ease: cinemaMotion.ease,
      }}
    >
      {children}
    </motion.div>
  )
}

export function StarBorder({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const { ref, running } = useEffectActivity()
  return (
    <div
      ref={ref}
      className={`rb-star-border ${className}`}
      data-running={running}
    >
      {children}
      <span className="rb-star-orbit" aria-hidden="true" />
    </div>
  )
}

export function SpotlightCard({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const { ref, running, fine } = useEffectActivity()
  const measure = useCachedBounds(ref)
  const frame = useRef(0)
  const point = useRef({ x: 0, y: 0 })
  const cancel = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }
  useEffect(() => {
    if (!running || !fine) cancel()
    return cancel
  }, [running, fine])
  return (
    <div
      ref={ref}
      className={`rb-spotlight ${className}`}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onPointerMove={(event) => {
        if (!running || !fine || event.pointerType !== 'mouse') return
        point.current.x = event.clientX
        point.current.y = event.clientY
        if (frame.current) return
        const target = event.currentTarget
        frame.current = requestAnimationFrame(() => {
          frame.current = 0
          if (!target.isConnected) return
          const rect = measure(target)
          target.style.setProperty(
            '--spot-x',
            `${point.current.x - rect.left}px`,
          )
          target.style.setProperty(
            '--spot-y',
            `${point.current.y - rect.top}px`,
          )
        })
      }}
      data-running={running && fine}
    >
      {children}
    </div>
  )
}

export function GlareHover({ active }: { active: boolean }) {
  const { running, fine } = useMotionPolicy()
  return (
    <span className="rb-glare-clip">
      <motion.span
        className="rb-glare"
        aria-hidden="true"
        initial={false}
        animate={{
          x: active && running && fine ? '180%' : '-180%',
          opacity: active && running && fine ? 0.5 : 0,
        }}
        transition={{ duration: duration.feature, ease: cinemaMotion.ease }}
      />
    </span>
  )
}

export function Magnet({ children }: { children: ReactNode }) {
  const { running, fine } = useMotionPolicy()
  const ref = useRef<HTMLSpanElement>(null)
  const measure = useCachedBounds(ref)
  const frame = useRef(0)
  const point = useRef({ x: 0, y: 0 })
  const x = useSpring(0, cinemaMotion.spring),
    y = useSpring(0, cinemaMotion.spring)
  const cancel = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }
  const reset = () => {
    cancel()
    x.set(0)
    y.set(0)
  }
  useEffect(() => {
    if (!running) {
      cancel()
      x.jump(0)
      y.jump(0)
    }
    return cancel
  }, [running, x, y])
  return (
    <span
      ref={ref}
      className="rb-magnet"
      onPointerLeave={reset}
      onPointerCancel={reset}
      onPointerMove={(event) => {
        if (!running || !fine || event.pointerType !== 'mouse') return
        point.current.x = event.clientX
        point.current.y = event.clientY
        if (frame.current) return
        const target = event.currentTarget
        frame.current = requestAnimationFrame(() => {
          frame.current = 0
          if (!target.isConnected) return
          const r = measure(target)
          x.set(
            Math.max(
              -4,
              Math.min(4, (point.current.x - r.left - r.width / 2) / 12),
            ),
          )
          y.set(
            Math.max(
              -3,
              Math.min(3, (point.current.y - r.top - r.height / 2) / 8),
            ),
          )
        })
      }}
    >
      <motion.span style={{ x, y }}>{children}</motion.span>
    </span>
  )
}

export function AnimatedList({
  children,
  className = '',
  as = 'div',
  label,
}: {
  children: ReactNode
  className?: string
  as?: 'ul' | 'div'
  label?: string
}) {
  const scope = useRef<HTMLDivElement | HTMLUListElement>(null)
  const seen = useRef(new WeakSet<Element>())
  const { running } = useMotionPolicy()
  useEffect(() => {
    const nodes = Array.from(scope.current?.children ?? []).filter(
      (node) => !seen.current.has(node),
    )
    nodes.forEach((node) => seen.current.add(node))
    if (!nodes.length || !running) return
    const animation = animate(
      nodes,
      { opacity: [0, 1], x: [12, 0] },
      {
        duration: duration.panel,
        delay: staggerDelay,
        ease: cinemaMotion.ease,
      },
    )
    return () => {
      animation.complete()
      animation.stop()
    }
  }, [children, running])
  return as === 'ul' ? (
    <ul
      ref={(node) => {
        scope.current = node!
      }}
      className={className}
      aria-label={label}
    >
      {children}
    </ul>
  ) : (
    <div
      ref={(node) => {
        scope.current = node!
      }}
      className={className}
      aria-label={label}
    >
      {children}
    </div>
  )
}

export function CountUp({ value }: { value: number }) {
  const { locale } = useI18n()
  const { running } = useMotionPolicy()
  const number = useMotionValue(value)
  const formatted = useTransform(number, (n) =>
    Math.round(n).toLocaleString(locale),
  )
  useEffect(() => {
    const controls = animate(number, value, {
      duration: running ? duration.scene : 0,
      ease: cinemaMotion.ease,
    })
    return () => controls.stop()
  }, [number, value, running])
  return (
    <span>
      <span className="sr-only">{value.toLocaleString(locale)}</span>
      <motion.span aria-hidden="true">{formatted}</motion.span>
    </span>
  )
}

export function MagicBento({ children }: { children: ReactNode }) {
  return (
    <div className="rb-magic-bento">
      {Children.map(children, (child) => (
        <SpotlightCard className="rb-bento-cell">{child}</SpotlightCard>
      ))}
    </div>
  )
}

export function ElasticSlider({
  value,
  onChange,
  label = 'Volume',
  className = '',
}: {
  value: number
  onChange: (value: number) => void
  label?: string
  className?: string
}) {
  const { locale } = useI18n()
  const { running, fine } = useMotionPolicy()
  const ref = useRef<HTMLSpanElement>(null)
  const measure = useCachedBounds(ref)
  const frame = useRef(0)
  const pointerX = useRef(0)
  const stretch = useSpring(1, { stiffness: 350, damping: 22 })
  const reset = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    stretch.set(1)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return (
    <span
      ref={ref}
      className={`rb-elastic-slider ${className}`}
      onPointerLeave={reset}
      onPointerCancel={reset}
      onPointerMove={(e) => {
        if (!running || !fine || e.buttons !== 1) return
        pointerX.current = e.clientX
        if (frame.current) return
        const target = e.currentTarget
        frame.current = requestAnimationFrame(() => {
          frame.current = 0
          if (!target.isConnected) return
          const r = measure(target)
          const over = Math.max(
            0,
            r.left - pointerX.current,
            pointerX.current - r.right,
          )
          stretch.set(1 + Math.min(over / 300, 0.12))
        })
      }}
    >
      <motion.span
        className="rb-elastic-stretch"
        style={{ scaleX: running ? stretch : 1 }}
      >
        <span className="rb-elastic-track">
          <span
            style={{
              width: '100%',
              transformOrigin: 'left',
              transform: `scaleX(${Math.min(1, Math.max(0, value))})`,
            }}
          />
        </span>
      </motion.span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        aria-label={label}
        aria-valuetext={formatPercent(locale, value)}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        onPointerUp={reset}
        onBlur={reset}
      />
    </span>
  )
}
