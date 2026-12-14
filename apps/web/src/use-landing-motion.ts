import { usePerformanceReducedMotion } from './performance/PerformanceProvider.tsx'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useAnimate } from 'motion/react'
import { duration, ease, distance, staggerDelay } from './motion/tokens.ts'

const subscribeVisibility = (callback: () => void) => {
  document.addEventListener('visibilitychange', callback)
  return () => document.removeEventListener('visibilitychange', callback)
}

export function useLandingMotion(paused: boolean, modalOpen: boolean) {
  const reduced = usePerformanceReducedMotion()
  const hidden = useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  )
  const stopped = paused || reduced || hidden || modalOpen
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const intro = useRef<ReturnType<typeof animate> | null>(null)

  useLayoutEffect(() => {
    const reveal = animate([
      [
        '.eyebrow-line',
        { scaleX: [0, 1] },
        { at: 0, duration: duration.scene, ease: ease.out },
      ],
      [
        '.title-brand',
        { y: [distance.scene, 0], opacity: [0.35, 1] },
        { at: 0, duration: duration.feature, ease: ease.out },
      ],
      [
        '.feature-reel',
        { y: [distance.panel, 0], opacity: [0.65, 1] },
        { at: staggerDelay(3), duration: duration.scene, ease: ease.out },
      ],
      [
        '.hero-actions',
        { y: [distance.control, 0], opacity: [0.85, 1] },
        { at: staggerDelay(4), duration: duration.panel, ease: ease.out },
      ],
    ])
    intro.current = reveal
    return () => reveal.stop()
  }, [animate])
  useLayoutEffect(() => {
    if (!stopped) return
    intro.current?.complete()
    for (const anim of scope.current?.getAnimations({ subtree: true }) ?? []) {
      if (
        anim.effect instanceof KeyframeEffect &&
        anim.effect.target instanceof Element &&
        anim.effect.target.closest('.feature-progress')
      ) {
        continue
      }
      if (
        anim.playState === 'running' &&
        anim.effect?.getComputedTiming().iterations !== Infinity
      ) {
        anim.finish()
      }
    }
  }, [stopped, scope])

  return { scope, stopped, reduced }
}
