import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from 'react'
import { animate, useInView } from 'motion/react'
import { flushSync } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import type { LibrarySort, MediaItem } from '@hollyfilms/shared/library'
import type { HomeShelfBrowse, HomeShelfId } from '../home-shelves.ts'
import { useMotionPolicy } from '../components/reactbits/policy.ts'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { duration, ease, staggerDelay } from '../motion/tokens.ts'
import { AppLink } from './AppLink.tsx'
import { Button } from './Button.tsx'
import { HorizontalRail } from './HorizontalRail.tsx'
import { MediaTile } from './MediaTile.tsx'
import { Skeleton } from './Skeleton.tsx'
import '../home.css'
import './home-shelf-formats.css'

type Props = Omit<
  ComponentProps<typeof MediaTile>,
  'item' | 'wide' | 'ranked' | 'footerAction'
> & {
  id: HomeShelfId | 'resume'
  title: string
  items: MediaItem[]
  browse?: HomeShelfBrowse
  browseHref?: string
  defer?: 'auto' | 'in-view'
  loading?: boolean
  onBrowse?: (browse?: HomeShelfBrowse, sort?: LibrarySort) => void
}

export const HomeMediaShelf = memo(function HomeMediaShelf({
  id,
  title,
  items,
  browse,
  browseHref,
  defer = 'auto',
  loading = false,
  onBrowse,
  ...tileProps
}: Props) {
  const { t } = useI18n()
  const { running } = useMotionPolicy()
  const shelf = useRef<HTMLElement>(null)
  const seen = useRef(new WeakSet<Element>())
  const inView = useInView(shelf, { once: true, margin: '100px 0px' })
  const [syncNear, setSyncNear] = useState(false)
  const near = inView || syncNear
  const [interacted, setInteracted] = useState(false)
  const pendingFocus = useRef<string>(undefined)
  const poster = id === 'recent' || id === 'series'
  const ranked = id === 'acclaimed'
  const resume = id === 'resume'
  const active = resume || near || interacted
  const headingId = 'home-shelf-' + id

  useLayoutEffect(() => {
    if (defer !== 'auto' || resume || near) return
    const rect = shelf.current?.getBoundingClientRect()
    if (!rect) return
    if (rect.top < window.innerHeight + 100 && rect.bottom > -100) {
      // Activate visible standalone shelves before first paint to avoid double-mount.
      // oxlint-disable-next-line react/set-state-in-effect
      setSyncNear(true)
    }
  }, [defer, resume, near])

  useLayoutEffect(() => {
    if (!active || !pendingFocus.current) return
    shelf.current
      ?.querySelector<HTMLButtonElement>(
        `[data-media-id="${CSS.escape(pendingFocus.current)}"] .media-tile-select`,
      )
      ?.focus({ preventScroll: true })
    pendingFocus.current = undefined
  }, [active])

  useEffect(() => {
    if (loading || !active) return
    const controls = new Set<ReturnType<typeof animate>>()
    const observer = new IntersectionObserver(
      (entries) => {
        let order = 0
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue
          observer.unobserve(target)
          if (seen.current.has(target)) continue
          seen.current.add(target)
          if (!running || target.contains(document.activeElement)) continue
          // Move the artwork inside the clipped cover. The hit target and the
          // anchor for the expanded preview stay still throughout the reveal.
          const art = target.querySelector<HTMLElement>(
            '.artwork-preview-trigger > .media-artwork',
          )
          const delay = staggerDelay(order++)
          if (art) {
            const entry = animate(
              art,
              {
                transform: [
                  poster ? 'translateY(1.4%) scale(1.055)' : 'scale(1.045)',
                  poster ? 'translateY(0%) scale(1)' : 'scale(1)',
                ],
                opacity: [0.7, 1],
              },
              { duration: duration.scene, delay, ease: ease.out },
            )
            controls.add(entry)
            void entry.then(() => controls.delete(entry))
          }
        }
      },
      { threshold: 0.1 },
    )
    for (const card of shelf.current!.querySelectorAll(
      '.home-shelf-track > *',
    )) {
      if (!seen.current.has(card)) observer.observe(card)
    }
    return () => {
      observer.disconnect()
      controls.forEach((control) => control.complete())
    }
  }, [active, items, loading, poster, running])

  return (
    <section
      ref={shelf}
      className={resume ? 'home-shelf home-resume' : 'home-shelf'}
      data-home-shelf={loading ? undefined : id}
      data-shelf-format={poster ? 'poster' : ranked ? 'ranked' : 'landscape'}
      aria-hidden={loading || undefined}
      aria-labelledby={loading ? undefined : headingId}
      onPointerOverCapture={
        active
          ? undefined
          : (event) => {
              const id =
                event.target instanceof Element
                  ? event.target.closest<HTMLElement>('[data-media-id]')
                      ?.dataset.mediaId
                  : undefined
              flushSync(() => setInteracted(true))
              if (id) {
                // Deliver the original entry to the mounted card: a stationary
                // mouse needs the dwell timer and a tap needs its input modality.
                shelf.current
                  ?.querySelector<HTMLButtonElement>(
                    `[data-media-id="${CSS.escape(id)}"] .media-tile-select`,
                  )
                  ?.dispatchEvent(
                    new PointerEvent('pointerover', {
                      pointerType: event.pointerType,
                      bubbles: true,
                    }),
                  )
              }
            }
      }
      onFocusCapture={
        active
          ? undefined
          : (event) => {
              // A keyboard or catalogue return can focus a title before scroll
              // brings the shelf into view. Restore it during the mount commit.
              pendingFocus.current =
                event.target.closest<HTMLElement>('[data-media-id]')?.dataset
                  .mediaId
              setInteracted(true)
            }
      }
    >
      <div className="home-section-header">
        <h2 id={loading ? undefined : headingId} tabIndex={-1}>
          {title}
        </h2>
        {(browse || browseHref) &&
          (loading ? (
            <Button
              variant="ghost"
              size="sm"
              className="home-shelf-link"
              disabled
            >
              {t('Voir tout')}
              <ChevronRight size={16} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="home-shelf-link"
            >
              <AppLink
                href={
                  browseHref ??
                  (browse === 'series' ? '/app/series' : '/app/movies')
                }
                onNavigate={
                  onBrowse
                    ? () =>
                        onBrowse(
                          browse,
                          id === 'acclaimed' ? 'rating' : undefined,
                        )
                    : undefined
                }
              >
                {t('Voir tout')}
                <ChevronRight size={16} aria-hidden="true" />
              </AppLink>
            </Button>
          ))}
      </div>
      {loading ? (
        <div className="home-shelf-track home-shelf-skeletons">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="home-rank-card">
              <Skeleton variant={poster ? 'poster' : 'backdrop'} />
            </div>
          ))}
        </div>
      ) : (
        (() => {
          const trackClassName = resume
            ? 'home-shelf-track home-resume-rail'
            : 'home-shelf-track'
          const cards = items.map((item, index) => {
            const tile = active ? (
              <MediaTile
                key={item.id}
                item={item}
                wide={!poster}
                ranked={ranked}
                {...tileProps}
              />
            ) : (
              <article
                key={item.id}
                className="home-shelf-placeholder"
                data-media-id={item.id}
                aria-label={item.title}
              >
                <button
                  type="button"
                  className="media-tile-select home-shelf-cover-slot"
                  aria-label={t('Voir la fiche de {title}', {
                    title: [item.title, item.episode]
                      .filter(Boolean)
                      .join(', '),
                  })}
                  onClick={() => tileProps.onSelect(item)}
                />
              </article>
            )
            return ranked ? (
              <div
                key={item.id}
                className="home-rank-card"
                role="group"
                aria-label={t('Rang {rank} sur {count}', {
                  rank: index + 1,
                  count: items.length,
                })}
              >
                <span className="home-rank-number" aria-hidden="true">
                  {index + 1}
                </span>
                {tile}
              </div>
            ) : (
              tile
            )
          })
          return (
            <HorizontalRail
              active={active}
              trackClassName={trackClassName}
              previousLabel={
                resume
                  ? t('Titres en cours précédents')
                  : t('Titres précédents · {section}', { section: title })
              }
              nextLabel={
                resume
                  ? t('Titres en cours suivants')
                  : t('Titres suivants · {section}', { section: title })
              }
              step={resume ? 'card' : 'page'}
            >
              {cards}
            </HorizontalRail>
          )
        })()
      )}
    </section>
  )
})
