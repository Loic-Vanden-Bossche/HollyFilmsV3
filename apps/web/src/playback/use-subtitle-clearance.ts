import { useLayoutEffect, type RefObject } from 'react'

/** Reserve the real control panel height, including wrapping and safe-area margins. */
export function useSubtitleClearance(
  stageRef: RefObject<HTMLElement | null>,
  controlsVisible: boolean,
) {
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const observed = new Set<Element>()
    const measure = () => {
      const controls = stage.querySelector<HTMLElement>(
        '.player-controls-layer',
      )
      const panel = controls?.querySelector<HTMLElement>('.player-controls')
      // Layout dimensions exclude Motion's entrance/exit transforms.
      const footprint = controls
        ? Math.max(controls.offsetHeight, panel?.offsetHeight ?? 0)
        : 0
      const clearance = controlsVisible && controls ? footprint + 16 : 0
      const overlayClearance = controlsVisible && controls ? footprint + 12 : 0
      stage.style.setProperty(
        '--player-controls-clearance',
        `${overlayClearance}px`,
      )
      const lift = Math.max(0, clearance - stage.clientHeight * 0.06)
      stage.style.setProperty('--subtitle-lift', `${lift}px`)
      for (const canvas of stage.querySelectorAll<HTMLCanvasElement>(
        '.player-subtitle-canvas',
      )) {
        // Fit the complete ASS/bitmap plane above the controls. Uniform scaling
        // preserves proportions and authored top captions instead of clipping them.
        const available = Math.max(
          0,
          stage.clientHeight - clearance - canvas.offsetTop,
        )
        const split = canvas.dataset.split === 'true'
        const slotHeight = split ? available / 2 : available
        const scale =
          (clearance || split) && canvas.offsetHeight
            ? Math.min(1, slotHeight / canvas.offsetHeight)
            : 1
        canvas.style.setProperty('--subtitle-plane-scale', String(scale))
        canvas.style.setProperty(
          '--subtitle-plane-y',
          split && canvas.dataset.subtitleSlot === 'primary'
            ? `${slotHeight}px`
            : '0px',
        )
      }
    }
    const resize = new ResizeObserver(measure)
    const refresh = () => {
      const targets = new Set<Element>([
        stage,
        ...stage.querySelectorAll(
          '.player-controls-layer, .player-controls, .player-subtitle-canvas',
        ),
      ])
      for (const element of observed) {
        if (!targets.has(element)) {
          resize.unobserve(element)
          observed.delete(element)
        }
      }
      for (const element of targets) {
        if (!observed.has(element)) {
          resize.observe(element)
          observed.add(element)
        }
      }
      measure()
    }
    // Renderers can attach asynchronously or replace their canvas on a track change.
    const mutations = new MutationObserver(refresh)
    mutations.observe(stage, { childList: true, subtree: true })
    refresh()
    return () => {
      resize.disconnect()
      mutations.disconnect()
    }
  }, [stageRef, controlsVisible])
}
