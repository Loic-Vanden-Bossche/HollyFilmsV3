import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'

type TriggerProps = {
  title?: string
  'aria-label'?: string
  'aria-describedby'?: string
  ref?: Ref<HTMLElement>
}

type AnchoredTooltipComponent = ComponentType<{
  anchor: HTMLElement | null
  open: boolean
  id: string
  content: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  onClose: () => void
}>

const TOOLTIP_DELAY_MS = 400
const PRELOAD_DELAY_MS = 100

let escapeSuppressed = false
let escapeFrame = 0

function suppressEscapeFocus() {
  escapeSuppressed = true
  if (escapeFrame) cancelAnimationFrame(escapeFrame)
  escapeFrame = requestAnimationFrame(() => {
    escapeFrame = 0
    escapeSuppressed = false
  })
}

function assignRef(
  ref: Ref<HTMLElement> | undefined,
  node: HTMLElement | null,
) {
  if (!ref) return
  if (typeof ref === 'function') ref(node)
  else (ref as { current: HTMLElement | null }).current = node
}

function matchesFocusVisible(element: HTMLElement) {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}

export function LazyTooltip({
  children,
  content,
  side = 'top',
  disabled = false,
}: {
  children: ReactElement<TriggerProps>
  content?: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  disabled?: boolean
}) {
  const id = useId()
  const label = content ?? children.props.title ?? children.props['aria-label']
  const [TooltipPopup, setTooltipPopup] =
    useState<AnchoredTooltipComponent | null>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const preloadTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const activeInteraction = useRef<'hover' | 'focus' | null>(null)
  const childRef = children.props.ref

  const setRef = useCallback(
    (node: HTMLElement | null) => {
      setAnchor(node)
      assignRef(childRef, node)
    },
    [childRef],
  )

  const clearTimers = useCallback(() => {
    clearTimeout(preloadTimer.current)
    clearTimeout(openTimer.current)
  }, [])

  useEffect(() => () => clearTimers(), [clearTimers])

  const close = useCallback(() => {
    activeInteraction.current = null
    clearTimers()
    setOpen(false)
  }, [clearTimers])

  const scheduleOpen = useCallback(
    (kind: 'hover' | 'focus') => {
      if (disabled || !label) return
      activeInteraction.current = kind
      clearTimers()
      const ensureLoaded = () => {
        void import('./Tooltip.tsx').then((module) => {
          setTooltipPopup(() => module.AnchoredTooltip)
        })
      }
      if (!TooltipPopup) {
        preloadTimer.current = setTimeout(ensureLoaded, PRELOAD_DELAY_MS)
      }
      openTimer.current = setTimeout(() => {
        if (activeInteraction.current === kind) {
          ensureLoaded()
          setOpen(true)
        }
      }, TOOLTIP_DELAY_MS)
    },
    [TooltipPopup, clearTimers, disabled, label],
  )

  const visible = open && !disabled && Boolean(label)
  const handlersRef = useRef({ scheduleOpen, close, visible })
  useEffect(() => {
    handlersRef.current = { scheduleOpen, close, visible }
  }, [scheduleOpen, close, visible])

  useEffect(() => {
    if (!anchor) return
    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      handlersRef.current.scheduleOpen('hover')
    }
    const onPointerLeave = () => {
      if (activeInteraction.current === 'hover') handlersRef.current.close()
    }
    const onPointerDown = () => {
      handlersRef.current.close()
    }
    const onClick = () => {
      handlersRef.current.close()
    }
    const onFocus = () => {
      if (!escapeSuppressed && matchesFocusVisible(anchor)) {
        handlersRef.current.scheduleOpen('focus')
      }
    }
    const onBlur = () => {
      if (activeInteraction.current === 'focus') handlersRef.current.close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        suppressEscapeFocus()
        if (handlersRef.current.visible) {
          event.preventDefault()
          event.stopPropagation()
          handlersRef.current.close()
        }
      }
    }
    anchor.addEventListener('pointerenter', onPointerEnter)
    anchor.addEventListener('pointerleave', onPointerLeave)
    anchor.addEventListener('pointerdown', onPointerDown)
    anchor.addEventListener('click', onClick)
    anchor.addEventListener('focus', onFocus)
    anchor.addEventListener('blur', onBlur)
    anchor.addEventListener('keydown', onKeyDown)
    return () => {
      anchor.removeEventListener('pointerenter', onPointerEnter)
      anchor.removeEventListener('pointerleave', onPointerLeave)
      anchor.removeEventListener('pointerdown', onPointerDown)
      anchor.removeEventListener('click', onClick)
      anchor.removeEventListener('focus', onFocus)
      anchor.removeEventListener('blur', onBlur)
      anchor.removeEventListener('keydown', onKeyDown)
    }
  }, [anchor])

  const trigger = cloneElement(children, {
    ref: setRef,
    title: undefined,
    'aria-describedby':
      [
        children.props['aria-describedby'],
        visible && TooltipPopup ? id : undefined,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  })

  return (
    <>
      {trigger}
      {TooltipPopup ? (
        <TooltipPopup
          anchor={anchor}
          open={visible}
          id={id}
          content={label}
          side={side}
          onClose={close}
        />
      ) : null}
    </>
  )
}
