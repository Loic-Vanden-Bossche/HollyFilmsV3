import { useEffect, useRef } from 'react'
import { useAnimate, useInView } from 'motion/react'
import { useMotionPolicy } from '../components/reactbits/policy.ts'
import './catalogue-backdrop.css'

export function CatalogueBackdrop({ paused = false }: { paused?: boolean }) {
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const visible = useInView(scope)
  const policy = useMotionPolicy(paused)
  const running = policy.running && visible
  const animations = useRef<ReturnType<typeof animate>[]>([])

  useEffect(() => {
    if (policy.reduced || !policy.profile.ambient) return
    const loops = [
      animate(
        '.catalogue-nebula-green',
        {
          transform: [
            'translate3d(-8%, -6%, 0) rotate(-18deg) scale(1)',
            'translate3d(12%, 14%, 0) rotate(12deg) scale(1.18)',
            'translate3d(-8%, -6%, 0) rotate(-18deg) scale(1)',
          ],
        },
        { duration: 24, repeat: Infinity, ease: 'easeInOut' },
      ),
      animate(
        '.catalogue-nebula-blue',
        {
          transform: [
            'translate3d(8%, 5%, 0) scale(1)',
            'translate3d(-15%, -12%, 0) scale(1.22)',
            'translate3d(8%, 5%, 0) scale(1)',
          ],
        },
        { duration: 30, repeat: Infinity, ease: 'easeInOut' },
      ),
    ]
    loops.forEach((loop) => loop.pause())
    animations.current = loops
    return () => {
      loops.forEach((loop) => loop.cancel())
      animations.current = []
    }
  }, [animate, policy.reduced, policy.profile.ambient])

  useEffect(() => {
    animations.current.forEach((loop) => (running ? loop.play() : loop.pause()))
  }, [running, policy.reduced, policy.profile.ambient])

  return (
    <div
      className="catalogue-backdrop"
      aria-hidden="true"
      data-motion={running ? 'running' : 'paused'}
    >
      <div ref={scope} className="catalogue-atmosphere">
        <div className="catalogue-nebula catalogue-nebula-green" />
        <div className="catalogue-nebula catalogue-nebula-blue" />
        <div className="catalogue-vignette" />
      </div>
    </div>
  )
}
