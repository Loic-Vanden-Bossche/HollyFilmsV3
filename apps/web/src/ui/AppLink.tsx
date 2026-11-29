import type { ComponentPropsWithRef, MouseEvent } from 'react'
import { navigateTo } from '../use-app-route.ts'

export type AppLinkProps = ComponentPropsWithRef<'a'> & {
  href: string
  replace?: boolean
  onNavigate?: () => void
}

export function AppLink({
  href,
  replace = false,
  onNavigate,
  onClick,
  target,
  download,
  ...props
}: AppLinkProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (target && target !== '_self') ||
      download != null
    ) {
      return
    }
    const url = new URL(href, window.location.origin)
    if (url.origin !== window.location.origin) return
    event.preventDefault()
    void navigateTo(href, replace ? 'replace' : 'push').then((navigated) => {
      if (navigated) onNavigate?.()
    })
  }

  return (
    <a
      {...props}
      href={href}
      target={target}
      download={download}
      onClick={handleClick}
    />
  )
}
