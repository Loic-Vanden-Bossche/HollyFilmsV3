// Application adaptations of React Bits. See SOURCES.md and ../react-bits.LICENSE.md.
import { useI18n } from '../../i18n/I18nProvider.tsx'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { cinemaMotion, useMotionPolicy } from './policy.ts'
import {
  duration,
  distance,
  staggerDelay,
  spring,
} from '../../motion/tokens.ts'
import './effects.css'

export function BlurText({
  text,
  className = '',
  delay = 0,
}: {
  text: string
  className?: string
  delay?: number
}) {
  const { running } = useMotionPolicy()
  const scope = useRef<HTMLSpanElement>(null)
  const controls = useRef<Animation[]>([])
  const animatedText = useRef<string | undefined>(undefined)

  useLayoutEffect(() => {
    const root = scope.current
    if (!root) return
    const nodes = Array.from(
      root.querySelectorAll<HTMLElement>(':scope > [aria-hidden="true"]'),
    )
    const settle = (node: HTMLElement) => {
      node.style.opacity = '1'
      node.style.removeProperty('transform')
    }
    const cancelAll = () => {
      controls.current.forEach((animation) => {
        animation.onfinish = null
        animation.cancel()
      })
      controls.current = []
      nodes.forEach(settle)
    }
    if (!running) {
      cancelAll()
      return
    }
    if (animatedText.current === text) return
    animatedText.current = text
    controls.current = nodes.flatMap((node, i) => {
      if (typeof node.animate !== 'function') {
        settle(node)
        return []
      }
      const animation = node.animate(
        [
          {
            opacity: 0.35,
            transform: `translateY(${distance.panel}px)`,
          },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: cinemaMotion.reveal * 1000,
          delay: (delay + staggerDelay(i)) * 1000,
          easing: `cubic-bezier(${cinemaMotion.ease.join(',')})`,
          fill: 'both',
        },
      )
      animation.onfinish = () => {
        animation.onfinish = null
        settle(node)
        animation.cancel()
      }
      return [animation]
    })
    return cancelAll
  }, [delay, running, text])

  return (
    <span ref={scope} className={`rb-blur-text ${className}`}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, i) => (
        <span aria-hidden="true" key={`${word}-${i}`}>
          {word}{' '}
        </span>
      ))}
    </span>
  )
}

export function ShinyText({ children }: { children: ReactNode }) {
  const { running } = useMotionPolicy()
  return (
    <span className="rb-shiny-text" data-running={running}>
      {children}
      <span className="rb-shiny-highlight" aria-hidden="true">
        {children}
      </span>
    </span>
  )
}

export function RotatingText({
  items,
  index,
}: {
  items: ReactNode[]
  index: number
}) {
  const { running } = useMotionPolicy()
  return (
    <div className="rb-rotating-text">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={index}
          initial={{
            opacity: 0,
            y: running ? distance.panel : 0,
          }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: running ? -distance.panel : 0 }}
          transition={{
            duration: running ? duration.panel : 0,
            ease: cinemaMotion.ease,
          }}
        >
          {items[index % items.length]}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

export function ClickSpark({ burst }: { burst: number }) {
  const { running } = useMotionPolicy()
  return (
    <span
      className="rb-click-spark"
      aria-hidden="true"
      data-burst={burst}
      data-running={running}
    >
      {burst > 0 && (
        <span key={burst}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4
            return (
              <span
                key={i}
                style={
                  {
                    '--spark-x': `${Math.cos(a) * 35}px`,
                    '--spark-y': `${Math.sin(a) * 35}px`,
                  } as import('react').CSSProperties
                }
              />
            )
          })}
        </span>
      )}
    </span>
  )
}

export function GooeyNav<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label?: string
}) {
  const { t } = useI18n()
  const id = useId(),
    { running } = useMotionPolicy()
  return (
    <nav className="rb-gooey-nav" aria-label={label ?? t('Bibliothèque')}>
      {items.map((item) => (
        <button
          type="button"
          key={item.value}
          aria-current={value === item.value ? 'page' : undefined}
          onClick={() => onChange(item.value)}
        >
          {value === item.value && (
            <motion.span
              className="rb-gooey-pill"
              layoutId={`${id}-pill`}
              transition={running ? spring.control : { duration: 0 }}
            />
          )}
          <span className="rb-nav-label">{item.label}</span>
        </button>
      ))}
    </nav>
  )
}
