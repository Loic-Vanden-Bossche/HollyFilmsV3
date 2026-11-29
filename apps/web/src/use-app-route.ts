import { useEffect, useState } from 'react'
import {
  appRouteUrl,
  parseAppLocation,
  readAppRoute,
  readNoticeParam,
  type AppDestination,
  type AppRoute,
} from './app-route.ts'

const routeEvent = 'hollyfilms:navigate'
const authReturnKey = 'hollyfilms-auth-return'
const authReturnPath =
  /^\/(app(?:\/(favorites|movies|series|collections))?|profile|notifications|requests|admin(?:\/requests)?)\/?$/
const deferredHistory = new WeakSet<Event>()
const publishRoute = () => window.dispatchEvent(new Event(routeEvent))
let scheduleRender = (action: () => void) => action()

export type PlaybackLeaveGuard = {
  playId: string
  confirmLeave: (targetHref: string) => Promise<boolean>
}

let activePlaybackGuard: PlaybackLeaveGuard | null = null
let guardPromptInFlight = false
let lastCommittedHref =
  typeof window !== 'undefined'
    ? window.location.pathname + window.location.search + window.location.hash
    : '/'

export function registerPlaybackGuard(guard: PlaybackLeaveGuard): () => void {
  activePlaybackGuard = guard
  return () => {
    if (activePlaybackGuard === guard) activePlaybackGuard = null
  }
}

function commitLocation(
  next: string,
  mode: 'push' | 'replace',
  previousPathname: string,
  previousSearch: string,
  previousHash: string,
) {
  const target = new URL(next, window.location.origin)
  const sameDocument =
    target.pathname === previousPathname && target.search === previousSearch
  window.history[mode === 'push' ? 'pushState' : 'replaceState'](
    window.history.state,
    '',
    next,
  )
  lastCommittedHref = next
  onRouteRender(publishRoute)
  if (sameDocument && target.hash !== previousHash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'popstate',
    (event) => {
      const targetHref =
        window.location.pathname + window.location.search + window.location.hash
      const targetDest = parseAppLocation(
        window.location.pathname,
        window.location.search,
      )
      if (
        activePlaybackGuard &&
        !guardPromptInFlight &&
        targetDest.kind !== 'library'
      ) {
        const previousHref = lastCommittedHref
        event.stopImmediatePropagation()
        window.history.pushState(window.history.state, '', previousHref)
        const restored = new URL(previousHref, window.location.origin)
        guardPromptInFlight = true
        void activePlaybackGuard.confirmLeave(targetHref).then(
          (allowed) => {
            guardPromptInFlight = false
            if (allowed) {
              commitLocation(
                targetHref,
                'replace',
                restored.pathname,
                restored.search,
                restored.hash,
              )
            }
          },
          () => {
            guardPromptInFlight = false
          },
        )
        return
      }
      lastCommittedHref = targetHref
    },
    { capture: true },
  )
}

export function onRouteRender(action: () => void) {
  scheduleRender(action)
}

// Commit history and begin data work at activation. Batch only the visual
// state (seed and route subscribers) when the browser has captured the old art.
export function holdRouteRender(action: () => void) {
  const previous = scheduleRender
  const queued: Array<() => void> = []
  scheduleRender = (render) => {
    queued.push(render)
  }
  try {
    action()
  } finally {
    scheduleRender = previous
  }
  return () => {
    queued.forEach(previous)
  }
}

/** Let the browser capture the outgoing dialog before route subscribers render Back. */
export function deferHistoryRender(
  event: PopStateEvent,
  transition: (render: () => void) => void,
) {
  deferredHistory.add(event)
  transition(() => window.dispatchEvent(new Event(routeEvent)))
}

export function rememberAppReturn() {
  try {
    if (authReturnPath.test(window.location.pathname))
      sessionStorage.setItem(
        authReturnKey,
        location.pathname + location.search + location.hash,
      )
    else sessionStorage.removeItem(authReturnKey)
  } catch {
    /* The URL still survives password authentication without storage. */
  }
}

export function takeAppReturn() {
  try {
    const saved = sessionStorage.getItem(authReturnKey)
    sessionStorage.removeItem(authReturnKey)
    const url = new URL(saved ?? '/app', window.location.origin)
    if (url.origin === location.origin && authReturnPath.test(url.pathname))
      return url.pathname + url.search + url.hash
  } catch {
    /* Fall back to the signed-in home when storage is unavailable. */
  }
  return '/app'
}

export async function navigateTo(
  href: string,
  mode: 'push' | 'replace' = 'push',
): Promise<boolean> {
  const target = new URL(href, window.location.origin)
  if (target.origin !== window.location.origin) {
    window.location.assign(target.href)
    return false
  }
  const next = target.pathname + target.search + target.hash
  const currentPathname = window.location.pathname
  const currentSearch = window.location.search
  const currentHash = window.location.hash
  const current = currentPathname + currentSearch + currentHash
  if (next === current) {
    if (target.hash) {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    return true
  }
  if (activePlaybackGuard && !guardPromptInFlight) {
    const nextDest = parseAppLocation(target.pathname, target.search)
    const staysOnPlayingItem =
      nextDest.kind === 'library' &&
      nextDest.route.play === activePlaybackGuard.playId
    if (!staysOnPlayingItem) {
      guardPromptInFlight = true
      try {
        const allowed = await activePlaybackGuard.confirmLeave(next)
        if (!allowed) return false
      } finally {
        guardPromptInFlight = false
      }
    }
  }
  commitLocation(next, mode, currentPathname, currentSearch, currentHash)
  return true
}

/** Progress replaces the address silently; navigation alone updates the screen. */
export function navigateApp(
  patch: Partial<AppRoute>,
  mode: 'push' | 'replace' | 'progress' = 'push',
) {
  const next = appRouteUrl(window.location.href, patch)
  const current = location.pathname + location.search + location.hash
  if (next === current) return
  window.history[mode === 'push' ? 'pushState' : 'replaceState'](
    window.history.state,
    '',
    next,
  )
  lastCommittedHref = next
  if (mode !== 'progress') onRouteRender(publishRoute)
}

export type AppLocation = {
  pathname: string
  search: string
  hash: string
  href: string
  destination: AppDestination
  notice: string | undefined
}

function readAppLocation(): AppLocation {
  const { pathname, search, hash } = window.location
  return {
    pathname,
    search,
    hash,
    href: pathname + search + hash,
    destination: parseAppLocation(pathname, search),
    notice: readNoticeParam(search),
  }
}

export function useAppLocation(): AppLocation {
  const [loc, setLoc] = useState(readAppLocation)
  useEffect(() => {
    const update = (event: Event) => {
      if (!deferredHistory.has(event)) setLoc(readAppLocation())
    }
    window.addEventListener('popstate', update)
    window.addEventListener(routeEvent, update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener(routeEvent, update)
    }
  }, [])
  return loc
}

function readLocation(
  previous?: AppRoute & { openedAt?: number },
  initialOpenedAt?: number,
) {
  const route = readAppRoute(window.location.search, window.location.pathname)
  const openedAt = route.play
    ? route.play === previous?.play
      ? previous.openedAt
      : (initialOpenedAt ?? Date.now())
    : undefined
  return { ...route, openedAt }
}

export function useAppRoute(initialOpenedAt?: number) {
  const [route, setRoute] = useState(() =>
    readLocation(undefined, initialOpenedAt),
  )
  useEffect(() => {
    const update = (event: Event) => {
      if (!deferredHistory.has(event)) setRoute(readLocation)
    }
    window.addEventListener('popstate', update)
    window.addEventListener(routeEvent, update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener(routeEvent, update)
    }
  }, [])
  return {
    ...route,
    restartOpening() {
      setRoute((current) => ({ ...current, openedAt: Date.now() }))
    },
  }
}
