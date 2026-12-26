import {
  formatDecimal,
  formatPercent,
  localizeText,
  pluralCategory,
} from '../i18n/messages.ts'
import { useMediaLocalization } from '../MediaLocalizations.tsx'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { Tooltip } from './Tooltip.tsx'
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import { duration, ease } from '../motion/tokens.ts'
import { motion } from 'motion/react'
import {
  X,
  Star,
  Play,
  Heart,
  Check,
  ExternalLink,
  Users,
  Clock3,
  Layers,
  MoreHorizontal,
  Captions,
} from 'lucide-react'
import type { MediaItem, LibraryPage } from '@hollyfilms/shared/library'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { Button } from './Button.tsx'
import { Select } from './Select.tsx'
import { MediaArtwork } from './MediaArtwork.tsx'
import { useArtworkNavigation } from './artwork-hero-context.ts'
import { ArtworkPreview } from './ArtworkPreview.tsx'
import { CardVideoPreview } from './CardVideoPreview.tsx'
import { formatDuration } from '../format-duration.ts'
import { AudioLanguages } from './AudioLanguages.tsx'
import {
  getLocalTrailers,
  getMediaDetails,
  getMediaRelations,
  getRelatedPage,
  getSeriesEpisodes,
  getSeriesSeasons,
  mediaRequest,
  safeExternalUrl,
  type MediaDetailsData,
  type MediaRelations,
  type WatchProviders,
  type ReviewPage,
} from '@hollyfilms/shared/media-details'
import { MediaRail } from './MediaRail.tsx'
import { MediaProviders, MediaReviews } from './MediaCommunity.tsx'
import { MediaTile } from './MediaTile.tsx'
import { useMediaDetailsMotion } from './use-media-details-motion.ts'
import { useBackdropWidth } from './use-backdrop-width.ts'
import {
  detailSections,
  scrollToDetailContent,
  useDetailSections,
} from './use-detail-sections.ts'
import { formatTime } from '../playback/format-time.ts'
import './media-card.css'
import '../home.css'
import '../player.css'
import './media-details.css'

const SubtitlePanel = lazy(() =>
  import('./SubtitlePanel.tsx').then((module) => ({
    default: module.SubtitlePanel,
  })),
)

export function MediaDetails({
  item: summary,
  session,
  userId,
  detailsData,
  relationsData,
  providersData,
  reviewsData,
  loadRelatedPage,
  onClose,
  onPlay,
  onSelect,
  onFavorite,
  onWatched,
}: {
  item: MediaItem
  session?: JellyfinSession
  userId?: string
  detailsData?: MediaDetailsData
  relationsData?: MediaRelations
  providersData?: WatchProviders
  reviewsData?: ReviewPage
  loadRelatedPage?: (
    filter: { parentId?: string; personId?: string },
    startIndex: number,
    signal?: AbortSignal,
  ) => Promise<LibraryPage>
  onPlay?: (item: MediaItem, resume: boolean, queue?: MediaItem[]) => void
  onSelect?: (item: MediaItem) => void
  onFavorite?: (item: MediaItem, value: boolean) => Promise<boolean>
  onWatched?: (item: MediaItem, value: boolean) => Promise<boolean>
  onClose: () => void
}) {
  const { t, locale } = useI18n()
  const localize = useMediaLocalization()
  const navigateArtwork = useArtworkNavigation()
  const backdropWidth = useBackdropWidth()
  const { scope, reduced, present, dismiss, sharedEntrance, cardFrame } =
    useMediaDetailsMotion(summary.id)
  const marker = useId()
  const collectionRequest = useRef<AbortController | null>(null)
  const outside = useRef(false)
  const queryClient = useQueryClient()
  const base = new URL('/jellyfin', window.location.origin).href
  const enabled = !!session && !!userId
  const key = ['media-details', session?.deviceId, userId, summary.id]
  const details = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      getMediaDetails(base, session!, userId!, summary.id, signal),
    enabled: enabled && !detailsData,
    staleTime: 60000,
    retry: false,
  })
  const relations = useQuery({
    queryKey: [...key, 'relations'],
    queryFn: ({ signal }) =>
      getMediaRelations(base, session!, userId!, summary.id, signal),
    enabled: enabled && !relationsData,
    staleTime: 60000,
    retry: false,
  })
  const data = detailsData ?? details.data,
    related = relationsData ?? relations.data
  const [patch, setPatch] = useState<Partial<MediaItem>>({}),
    [pending, setPending] = useState(''),
    [actionError, setActionError] = useState('')
  const [collectionPatches, setCollectionPatches] = useState<
    Record<string, Partial<MediaItem>>
  >({})
  const [episodePatches, setEpisodePatches] = useState<
    Record<
      string,
      { played?: boolean; progress?: number; playbackPosition?: number }
    >
  >({})
  const item = localize({ ...(data?.item ?? summary), ...patch })
  const isSeries = item.kind === 'Série'
  const seasonsQuery = useQuery({
    queryKey: [...key, 'seasons'],
    queryFn: ({ signal }) =>
      getSeriesSeasons(base, session!, userId!, summary.id, signal),
    enabled: enabled && isSeries && !detailsData?.seasons,
    staleTime: 60000,
    retry: false,
  })
  const seasons = detailsData?.seasons ?? seasonsQuery.data ?? []
  const [selectedSeasonId, setSelectedSeasonId] = useState('')
  const activeSeasonId = seasons.some(
    (season) => season.id === selectedSeasonId,
  )
    ? selectedSeasonId
    : (seasons[0]?.id ?? '')
  const episodesQuery = useQuery({
    queryKey: [...key, 'episodes', 'all'],
    queryFn: ({ signal }) =>
      getSeriesEpisodes(base, session!, userId!, summary.id, undefined, signal),
    enabled: enabled && isSeries && !detailsData?.episodes,
    staleTime: 60000,
    retry: false,
  })
  const rawEpisodes = (
    detailsData?.episodes ??
    episodesQuery.data ??
    []
  ).filter((ep) => {
    if (!activeSeasonId) return true
    const selectedSeason = seasons.find((s) => s.id === activeSeasonId)
    if (ep.seasonId) return ep.seasonId === activeSeasonId
    return selectedSeason
      ? ep.seasonNumber === selectedSeason.seasonNumber
      : true
  })
  const episodes = rawEpisodes.map((ep) => {
    const epPatch = episodePatches[ep.id]
    return epPatch
      ? {
          ...ep,
          played: epPatch.played ?? ep.played,
          progress: epPatch.progress ?? ep.progress,
          playbackPosition: epPatch.playbackPosition ?? ep.playbackPosition,
          item: {
            ...ep.item,
            watched: epPatch.played ?? ep.played,
            progress: epPatch.progress ?? ep.progress,
            playbackPosition: epPatch.playbackPosition ?? ep.playbackPosition,
          },
        }
      : ep
  })
  const localTrailersQuery = useQuery({
    queryKey: [...key, 'local-trailers'],
    queryFn: ({ signal }) =>
      getLocalTrailers(base, session!, userId!, summary.id, signal),
    enabled: enabled && !detailsData?.localTrailers,
    staleTime: 60000,
    retry: false,
  })
  const localTrailers =
    detailsData?.localTrailers ?? localTrailersQuery.data ?? []
  const primaryLocalTrailer = localTrailers[0]
  const localTrailerStreamUrl =
    primaryLocalTrailer && session
      ? `${base.replace(/\/$/, '')}/Videos/${encodeURIComponent(primaryLocalTrailer.id)}/stream.mp4?api_key=${encodeURIComponent(session.accessToken)}&static=true`
      : primaryLocalTrailer?.trailers?.[0]?.url
  const [playingTrailer, setPlayingTrailer] = useState(false)
  const [region, setRegion] = useState(() => {
    try {
      const stored = localStorage.getItem(
        'hollyfilms-region-' + (userId ?? 'preview'),
      )
      return stored && /^[A-Z]{2}$/.test(stored) ? stored : 'FR'
    } catch {
      return 'FR'
    }
  })
  const [page, setPage] = useState(1)
  const [showSubtitles, setShowSubtitles] = useState(false)
  const [selectedSubtitleEpisodeId, setSelectedSubtitleEpisodeId] = useState('')
  const [reviewRequested, setReviewRequested] = useState(false)
  const providers = useQuery({
    queryKey: [...key, 'providers', region],
    queryFn: ({ signal }) =>
      mediaRequest<WatchProviders>(
        session!,
        summary.id + '/providers?region=' + region,
        { signal },
      ),
    enabled: enabled && !providersData,
    placeholderData: keepPreviousData,
    staleTime: 60000,
    retry: false,
  })
  const reviews = useQuery({
    queryKey: [...key, 'reviews', page],
    queryFn: ({ signal }) =>
      mediaRequest<ReviewPage>(session!, summary.id + '/reviews?page=' + page, {
        signal,
      }),
    enabled: enabled && !reviewsData,
    staleTime: 30000,
    retry: false,
  })
  const [browsing, setBrowsing] = useState<{
    id: string
    title: string
    type: 'collection' | 'person'
    opener: HTMLElement | null
  }>()
  const activeReviews = reviewsData ?? reviews.data
  const activeProviders = providersData ?? providers.data
  const showEpisodes = isSeries
  const showScenes = Boolean(data?.chapters.length)
  const showCredits = Boolean(
    data?.directors.length || data?.writers.length || data?.studios.length,
  )
  const showCast = Boolean(data?.people.length || showCredits)
  const showRelated = Boolean(
    related?.collections.length ||
    related?.similar.length ||
    related?.errors.length ||
    browsing,
  )
  const showReviews = Boolean(
    activeReviews?.items.length ||
    activeReviews?.own ||
    reviews.isError ||
    reviewRequested,
  )
  const showProviders = Boolean(
    (activeProviders?.status === 'ready' &&
      (activeProviders.providers.length > 0 ||
        activeProviders.regions.length > 1 ||
        region !== 'FR')) ||
    providers.isError,
  )
  const visibleSections = detailSections.filter(([id]) => {
    if (id === 'detail-overview') return true
    if (id === 'detail-episodes') return showEpisodes
    if (id === 'detail-scenes') return showScenes
    if (id === 'detail-cast') return showCast
    if (id === 'detail-related') return showRelated
    if (id === 'detail-reviews') return showReviews
    if (id === 'detail-providers') return showProviders
    return false
  })
  const { active: activeSection, selectSection } = useDetailSections(
    scope,
    visibleSections.map(([id]) => id),
  )
  function openBrowser(next: Omit<NonNullable<typeof browsing>, 'opener'>) {
    setBrowsing({
      ...next,
      opener:
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null,
    })
  }
  const browser = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const members = useInfiniteQuery({
    queryKey: [...key, 'browse', browsing?.type, browsing?.id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      loadRelatedPage
        ? loadRelatedPage(
            browsing?.type === 'person'
              ? { personId: browsing.id }
              : { parentId: browsing?.id },
            pageParam,
            signal,
          )
        : getRelatedPage(
            base,
            session!,
            userId!,
            browsing?.type === 'person'
              ? { personId: browsing.id }
              : { parentId: browsing?.id },
            pageParam,
            signal,
          ),
    getNextPageParam: (last, pages) =>
      pages.reduce((n, p) => n + p.items.length, 0) < last.total
        ? pages.reduce((n, p) => n + p.items.length, 0)
        : undefined,
    enabled: (enabled || !!loadRelatedPage) && !!browsing,
    retry: false,
  })
  const memberItems = members.data?.pages.flatMap((p) => p.items) ?? []
  useLayoutEffect(() => {
    const dialog = scope.current
    const target = browsing ? browser.current : returnTo.current
    returnTo.current = null
    if (!dialog || !target || !dialog.contains(target)) return
    target.focus({ preventScroll: true })
    scrollToDetailContent(dialog, target, browsing ? 'start' : 'nearest')
  }, [browsing, scope])
  async function update(
    target: MediaItem,
    kind: 'favorite' | 'watched',
    value: boolean,
  ) {
    const fn = kind === 'favorite' ? onFavorite : onWatched
    if (!fn) return value
    const result = await fn(target, value)
    setCollectionPatches((old) => ({
      ...old,
      [target.id]: { ...old[target.id], [kind]: result },
    }))
    if (target.id === item.id)
      setPatch((p) => ({
        ...p,
        [kind]: result,
        ...(kind === 'watched'
          ? {
              progress: result ? 1 : 0,
              playbackPosition: 0,
              remainingMinutes: undefined,
            }
          : {}),
      }))
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: key, exact: true }),
      queryClient.invalidateQueries({ queryKey: [...key, 'seasons'] }),
      queryClient.invalidateQueries({ queryKey: [...key, 'episodes'] }),
      queryClient.invalidateQueries({
        queryKey: [...key, 'relations'],
        exact: true,
      }),
      queryClient.invalidateQueries({ queryKey: [...key, 'browse'] }),
    ])
    return result
  }
  async function action(kind: 'favorite' | 'watched') {
    setPending(kind)
    setActionError('')
    try {
      await update(item, kind, !item[kind])
    } catch {
      setActionError('La modification n’a pas été enregistrée. Réessayez.')
    } finally {
      setPending('')
    }
  }
  async function playCollection(
    control: HTMLElement,
    collectionId = browsing?.id,
  ) {
    if (!collectionId || (!loadRelatedPage && (!session || !userId))) return
    collectionRequest.current?.abort()
    const controller = new AbortController()
    collectionRequest.current = controller
    setPending('collection')
    setActionError('')
    try {
      const current =
        browsing?.type === 'collection' && browsing.id === collectionId
      let queue = current ? [...memberItems] : [],
        total = current ? members.data?.pages[0]?.total : undefined
      while (total === undefined || queue.length < total) {
        const next = loadRelatedPage
          ? await loadRelatedPage(
              { parentId: collectionId },
              queue.length,
              controller.signal,
            )
          : await getRelatedPage(
              base,
              session!,
              userId!,
              { parentId: collectionId },
              queue.length,
              controller.signal,
            )
        if (!next.items.length && next.total > queue.length)
          throw new Error(t('Collection incomplète'))
        queue.push(...next.items)
        total = next.total
      }
      if (!queue.length)
        setActionError('Aucun titre accessible dans cette collection.')
      if (queue.length && !controller.signal.aborted && onPlay)
        navigateArtwork(control, 'player', () => onPlay(queue[0], true, queue))
    } catch {
      if (!controller.signal.aborted)
        setActionError('Impossible de charger la collection. Réessayez.')
    } finally {
      setPending('')
    }
  }
  const navigate = onSelect ?? (() => {})
  useEffect(() => {
    return () => {
      collectionRequest.current?.abort()
    }
  }, [])
  function close() {
    collectionRequest.current?.abort()
    dismiss(onClose)
  }
  function isOutside(x: number, y: number) {
    const rect = scope.current.getBoundingClientRect()
    return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom
  }
  const subtitleLanguages = [
    ...new Set([
      ...(item.subtitleLanguages ?? []),
      ...episodes.flatMap((ep) =>
        ep.subtitleStreams
          .map((s) => s.language)
          .filter((lang): lang is string => Boolean(lang)),
      ),
    ]),
  ]
  const activeSubtitleEpisode =
    episodes.find((ep) => ep.id === selectedSubtitleEpisodeId) ?? episodes[0]
  const contents = (
    <>
      <div className="detail-toolbar">
        <nav
          className="detail-section-nav"
          aria-label={t('Sections de la fiche')}
        >
          {visibleSections.map(([id, label]) => (
            <button
              key={id}
              aria-controls={id}
              aria-current={activeSection === id ? 'location' : undefined}
              onClick={() => selectSection(id)}
            >
              {activeSection === id && (
                <motion.span
                  className="detail-nav-marker"
                  layoutId={reduced || !present ? undefined : marker}
                  aria-hidden="true"
                  transition={{
                    duration: reduced ? 0 : duration.panel,
                    ease: ease.out,
                  }}
                />
              )}
              {t(label)}
            </button>
          ))}
        </nav>
        <Tooltip>
          <motion.button
            className="media-detail-close glass-control"
            aria-label={t('Fermer la fiche')}
            onClick={() => void close()}
            whileTap={reduced ? undefined : { scale: 0.9 }}
          >
            <X size={20} />
          </motion.button>
        </Tooltip>
      </div>
      <div className="media-detail-art">
        <div className="detail-art-reveal">
          <MediaArtwork
            source={item.backdrop ?? item.poster}
            session={session}
            width={backdropWidth}
            reveal="shared"
            eager
          />
        </div>
      </div>

      <div className="media-detail-body">
        {item.poster && (
          <div className="media-detail-poster">
            <MediaArtwork
              source={item.poster}
              session={session}
              width={400}
              reveal="shared"
              eager
            />
          </div>
        )}
        <p id="detail-overview" className="home-eyebrow">
          {t(item.kind)} {item.year && '· ' + item.year}
        </p>
        <h2 id={present ? 'media-detail-title' : undefined}>{item.title}</h2>
        <div className="home-meta">
          {item.minutes && (
            <span>{formatDuration(item.minutes, t, locale)}</span>
          )}
          {item.classification && (
            <span className="home-rating">{item.classification}</span>
          )}
          {item.rating != null && (
            <span>
              <Star size={13} aria-hidden="true" />
              {formatDecimal(locale, item.rating)}
            </span>
          )}
          {item.criticRating != null && (
            <span>
              <span className="sr-only">
                {t('Rotten Tomatoes\u00A0: {rating}', {
                  rating: formatPercent(locale, item.criticRating / 100),
                })}
              </span>
              <span aria-hidden="true">🍅</span>
              <span aria-hidden="true">
                {formatPercent(locale, item.criticRating / 100)}
              </span>
            </span>
          )}
          {item.watched && <span className="text-success">{t('Déjà vu')}</span>}
        </div>
        {item.episode && <p className="media-detail-episode">{item.episode}</p>}
        <p className="media-detail-overview">
          {item.overview ||
            t('Le synopsis de ce titre n’est pas encore disponible.')}
        </p>
        {item.genres.length > 0 && (
          <div className="media-genres">
            {item.genres.map((genre) => (
              <span key={genre}>{genre}</span>
            ))}
          </div>
        )}
        {(onPlay || onFavorite || onWatched) && (
          <div className="media-play-actions">
            {onPlay && (
              <motion.button
                className="home-primary"
                data-artwork-open="player"
                onClick={(event) =>
                  navigateArtwork(event.currentTarget, 'player', () =>
                    onPlay(item, true),
                  )
                }
                whileTap={reduced ? undefined : { scale: 0.97 }}
              >
                <Play size={18} fill="currentColor" />{' '}
                {item.progress > 0
                  ? t('Reprendre')
                  : item.kind === 'Série'
                    ? t('Lire la série')
                    : t('Lire')}
              </motion.button>
            )}
            {onPlay && item.progress > 0 && (
              <button
                className="glass-control"
                data-artwork-open="player"
                onClick={(event) =>
                  navigateArtwork(event.currentTarget, 'player', () =>
                    onPlay(item, false),
                  )
                }
              >
                {t('Depuis le début')}
              </button>
            )}
            {onFavorite && (
              <Tooltip>
                <button
                  className="glass-control"
                  aria-label={
                    item.favorite
                      ? t('Retirer des favoris')
                      : t('Ajouter aux favoris')
                  }
                  aria-pressed={!!item.favorite}
                  disabled={!!pending}
                  onClick={() => void action('favorite')}
                >
                  <Heart
                    size={19}
                    fill={item.favorite ? 'currentColor' : 'none'}
                  />
                </button>
              </Tooltip>
            )}
            {onWatched && (
              <Tooltip>
                <button
                  className="glass-control"
                  aria-label={
                    item.watched
                      ? t('Marquer comme non vu')
                      : t('Marquer comme vu')
                  }
                  aria-pressed={!!item.watched}
                  disabled={!!pending}
                  onClick={() => void action('watched')}
                >
                  <Check size={19} />
                </button>
              </Tooltip>
            )}
            {primaryLocalTrailer && (localTrailerStreamUrl || onPlay) ? (
              <Button
                type="button"
                variant="secondary"
                className="glass-control"
                aria-expanded={playingTrailer}
                onClick={() => {
                  if (localTrailerStreamUrl) {
                    setPlayingTrailer((value) => !value)
                  } else if (onPlay) {
                    onPlay(primaryLocalTrailer, false)
                  }
                }}
              >
                <Play size={15} aria-hidden="true" />
                {t('Bande-annonce')}
              </Button>
            ) : (
              !!item.trailers?.length && (
                <a
                  className="glass-control"
                  href={safeExternalUrl(
                    item.trailers.find((t) => safeExternalUrl(t.url))?.url,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('Bande-annonce')} <ExternalLink size={15} />
                </a>
              )
            )}
          </div>
        )}
        {playingTrailer && localTrailerStreamUrl && (
          <div className="detail-trailer-player glass-panel">
            <div className="detail-trailer-header">
              <span>{primaryLocalTrailer?.title || t('Bande-annonce')}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPlayingTrailer(false)}
              >
                {t('Fermer la bande-annonce')}
              </Button>
            </div>
            <video controls autoPlay playsInline src={localTrailerStreamUrl} />
          </div>
        )}
        {actionError && (
          <p role="alert" className="detail-error">
            {localizeText(t, actionError)}
          </p>
        )}
        {item.progress > 0 && (
          <p className="media-detail-progress">
            {t('{percent} visionné', {
              percent: formatPercent(locale, item.progress),
            })}
            {item.remainingMinutes
              ? ' · ' +
                t('Encore {duration}', {
                  duration: formatDuration(item.remainingMinutes, t, locale),
                })
              : ''}
          </p>
        )}
        {item.quality ||
        item.audioLanguages?.length ||
        subtitleLanguages.length ||
        item.editions?.length ? (
          <dl className="media-detail-specs">
            {item.quality && (
              <div>
                <dt>{t('Qualité disponible')}</dt>
                <dd>{item.quality}</dd>
              </div>
            )}
            {Boolean(item.audioLanguages?.length) && (
              <div>
                <dt>{t('Langues audio')}</dt>
                <dd>
                  <AudioLanguages languages={item.audioLanguages!} />
                </dd>
              </div>
            )}
            {Boolean(subtitleLanguages.length) && (
              <div>
                <dt>{t('Sous-titres')}</dt>
                <dd>
                  <AudioLanguages
                    languages={subtitleLanguages}
                    kind="subtitles"
                  />
                </dd>
              </div>
            )}
            {Boolean(item.editions?.length) && (
              <div>
                <dt>{t('Éditions')}</dt>
                <dd>
                  {item
                    .editions!.map((edition) => localizeText(t, edition))
                    .join(' · ')}
                </dd>
              </div>
            )}
          </dl>
        ) : null}
        {session &&
          (item.kind === 'Film' || item.kind === 'Épisode' || isSeries) && (
            <details
              className="subtitle-detail glass-panel"
              open={showSubtitles}
              onToggle={(event) => setShowSubtitles(event.currentTarget.open)}
            >
              <summary>{t('Sous-titres externes')}</summary>
              {showSubtitles &&
                (isSeries ? (
                  episodesQuery.isPending && !detailsData?.episodes ? (
                    <p role="status">{t('Chargement…')}</p>
                  ) : !activeSubtitleEpisode ? (
                    <p className="detail-status">
                      {t(
                        'Aucun épisode disponible pour gérer les sous-titres.',
                      )}
                    </p>
                  ) : (
                    <div className="detail-series-subtitles">
                      {episodes.length > 1 && (
                        <label className="detail-field">
                          {t('Épisode pour les sous-titres')}
                          <Select
                            aria-label={t('Épisode pour les sous-titres')}
                            value={activeSubtitleEpisode.id}
                            onValueChange={setSelectedSubtitleEpisodeId}
                          >
                            {episodes.map((ep) => (
                              <option key={ep.id} value={ep.id}>
                                {`S${ep.seasonNumber} · E${ep.episodeNumber} · ${ep.name}`}
                              </option>
                            ))}
                          </Select>
                        </label>
                      )}
                      <Suspense
                        fallback={<p role="status">{t('Chargement…')}</p>}
                      >
                        <SubtitlePanel
                          key={activeSubtitleEpisode.id}
                          session={session}
                          itemId={activeSubtitleEpisode.id}
                        />
                      </Suspense>
                    </div>
                  )
                ) : (
                  <Suspense fallback={<p role="status">{t('Chargement…')}</p>}>
                    <SubtitlePanel session={session} itemId={item.id} />
                  </Suspense>
                ))}
            </details>
          )}
        {enabled && details.isPending && (
          <p role="status" className="detail-status">
            {t('Chargement de la fiche complète…')}
          </p>
        )}
        {details.isError && (
          <p role="alert" className="detail-status">
            {t('La fiche complète n’a pas pu être chargée.')}{' '}
            <button onClick={() => void details.refetch()}>
              {t('Réessayer')}
            </button>
          </p>
        )}
        {!!data?.tags.length && (
          <details className="detail-tags">
            <summary>
              {t('Étiquettes')} <span>{data.tags.length}</span>
            </summary>
            <div>
              {data.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </details>
        )}
        {!!data?.links.length && (
          <div
            className="detail-external-links"
            aria-label={t('Liens externes')}
          >
            {data.links.map((link) => (
              <a
                key={link.url}
                href={safeExternalUrl(link.url)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.name}
                <ExternalLink size={14} />
              </a>
            ))}
          </div>
        )}
      </div>
      <div className="detail-sections">
        {showEpisodes && (
          <section
            id="detail-episodes"
            className="detail-episodes"
            aria-labelledby="detail-episodes-title"
          >
            <div className="detail-section-heading">
              <h3 id="detail-episodes-title">
                {t('Épisodes')} <span>{episodes.length}</span>
              </h3>
            </div>
            {seasons.length > 0 &&
              (seasons.length <= 6 ? (
                <div
                  role="tablist"
                  aria-label={t('Saisons')}
                  className="detail-season-tabs"
                >
                  {seasons.map((season) => {
                    const active = season.id === activeSeasonId
                    return (
                      <button
                        key={season.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className="detail-season-tab"
                        onClick={() => {
                          setSelectedSeasonId(season.id)
                          setSelectedSubtitleEpisodeId('')
                        }}
                      >
                        {season.name}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="detail-season-select">
                  <Select
                    aria-label={t('Saisons')}
                    value={activeSeasonId}
                    onValueChange={(value) => {
                      setSelectedSeasonId(value)
                      setSelectedSubtitleEpisodeId('')
                    }}
                  >
                    {seasons.map((season) => (
                      <option key={season.id} value={season.id}>
                        {season.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            {episodesQuery.isPending && !detailsData?.episodes ? (
              <p role="status" className="detail-status">
                {t('Chargement des épisodes…')}
              </p>
            ) : episodesQuery.isError && !detailsData?.episodes ? (
              <p role="alert" className="detail-status">
                {t('Impossible de charger les épisodes.')}{' '}
                <button onClick={() => void episodesQuery.refetch()}>
                  {t('Réessayer')}
                </button>
              </p>
            ) : episodes.length === 0 ? (
              <p className="detail-status">
                {t('Aucun épisode disponible pour cette saison.')}
              </p>
            ) : (
              <ol className="detail-episode-list">
                {episodes.map((ep) => {
                  const epSubLangs = [
                    ...new Set(
                      ep.subtitleStreams
                        .map((s) => s.language)
                        .filter((lang): lang is string => Boolean(lang)),
                    ),
                  ]
                  const playLabel =
                    ep.progress > 0 && !ep.played ? t('Reprendre') : t('Lire')
                  const watchedLabel = ep.played
                    ? t('Marquer comme non vu')
                    : t('Marquer comme vu')
                  return (
                    <li key={ep.id} className="detail-episode-row">
                      <div className="detail-episode-thumb">
                        <MediaArtwork
                          source={ep.image ?? item.backdrop ?? item.poster}
                          session={session}
                          width={400}
                        />
                        {ep.progress > 0 && !ep.played && (
                          <span
                            className="media-progress"
                            role="progressbar"
                            aria-label={t('Progression de {title}', {
                              title: ep.name,
                            })}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(ep.progress * 100)}
                          >
                            <span
                              style={{
                                width: `${Math.round(ep.progress * 100)}%`,
                              }}
                            />
                          </span>
                        )}
                      </div>
                      <div className="detail-episode-info">
                        <div className="detail-episode-header">
                          <strong>
                            {ep.episodeNumber > 0
                              ? `${ep.episodeNumber}. `
                              : ''}
                            {ep.name}
                          </strong>
                          {ep.runtimeMinutes != null && (
                            <span className="detail-episode-duration">
                              {formatDuration(ep.runtimeMinutes, t, locale)}
                            </span>
                          )}
                        </div>
                        {ep.overview && (
                          <p className="detail-episode-overview">
                            {ep.overview}
                          </p>
                        )}
                        {epSubLangs.length > 0 && (
                          <div className="detail-episode-meta">
                            <AudioLanguages
                              languages={epSubLangs}
                              kind="subtitles"
                            />
                          </div>
                        )}
                      </div>
                      <div className="detail-episode-actions">
                        {onPlay && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            data-artwork-open="player"
                            onClick={(event) =>
                              navigateArtwork(
                                event.currentTarget,
                                'player',
                                () =>
                                  onPlay(
                                    ep.item,
                                    ep.progress > 0 && !ep.played,
                                    episodes.map((entry) => entry.item),
                                  ),
                              )
                            }
                          >
                            <Play
                              size={15}
                              fill="currentColor"
                              aria-hidden="true"
                            />
                            {playLabel}
                          </Button>
                        )}
                        {onWatched && (
                          <Tooltip content={watchedLabel}>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="detail-episode-watched"
                              aria-pressed={ep.played}
                              disabled={!!pending}
                              onClick={async () => {
                                setPending('episode-' + ep.id)
                                setActionError('')
                                try {
                                  const nextPlayed = await update(
                                    ep.item,
                                    'watched',
                                    !ep.played,
                                  )
                                  setEpisodePatches((old) => ({
                                    ...old,
                                    [ep.id]: {
                                      played: nextPlayed,
                                      progress: nextPlayed ? 1 : 0,
                                      playbackPosition: 0,
                                    },
                                  }))
                                } catch {
                                  setActionError(
                                    'La modification n’a pas été enregistrée. Réessayez.',
                                  )
                                } finally {
                                  setPending('')
                                }
                              }}
                            >
                              <Check size={16} aria-hidden="true" />
                              <span className="sr-only">{watchedLabel}</span>
                            </Button>
                          </Tooltip>
                        )}
                        {session && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedSubtitleEpisodeId(ep.id)
                              setShowSubtitles(true)
                              const el =
                                scope.current?.querySelector<HTMLElement>(
                                  '.subtitle-detail',
                                )
                              if (el && scope.current)
                                scrollToDetailContent(
                                  scope.current,
                                  el,
                                  'nearest',
                                )
                            }}
                          >
                            <Captions size={15} aria-hidden="true" />
                            {t('Sous-titres')}
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        )}
        {showScenes && (
          <div id="detail-scenes">
            <MediaRail
              title={t('Scènes')}
              kind="scene"
              count={data?.chapters.length ?? 0}
            >
              {data?.chapters.map((chapter, index) => {
                const time = formatTime(chapter.position)
                const play = onPlay
                  ? () =>
                      onPlay(
                        { ...item, playbackPosition: chapter.position },
                        true,
                      )
                  : undefined
                return (
                  <ArtworkPreview
                    key={index}
                    title={chapter.name}
                    hoverVideo={
                      session &&
                      userId && (
                        <CardVideoPreview
                          key={item.id + ':' + chapter.position}
                          item={item}
                          session={session}
                          userId={userId}
                          startSeconds={chapter.position}
                        />
                      )
                    }
                    wide
                    triggerOverlay={
                      <div className="detail-card-caption">
                        <span className="detail-card-caption-title">
                          {chapter.name}
                        </span>
                        <span className="detail-card-caption-meta">{time}</span>
                      </div>
                    }
                    selectLabel={
                      play
                        ? t('Lire {chapter} à {time}', {
                            chapter: chapter.name,
                            time,
                          })
                        : undefined
                    }
                    onSelect={play}
                    destination={play ? 'player' : undefined}
                    artwork={
                      <MediaArtwork
                        source={chapter.image}
                        session={session}
                        width={600}
                      />
                    }
                  >
                    <h4 className="artwork-preview-title">{chapter.name}</h4>
                    <p className="detail-preview-meta">
                      <Clock3 size={14} aria-hidden="true" />
                      {time}
                    </p>
                    {play && (
                      <button
                        className="detail-preview-action glass-control"
                        data-artwork-open="player"
                        onClick={(event) =>
                          navigateArtwork(event.currentTarget, 'player', play)
                        }
                      >
                        <Play size={16} aria-hidden="true" />
                        {t('Lire')}
                      </button>
                    )}
                  </ArtworkPreview>
                )
              })}
            </MediaRail>
          </div>
        )}
        {showCast && (
          <div id="detail-cast">
            {showCredits && (
              <dl className="detail-credits">
                {[
                  [t('Réalisation'), data?.directors],
                  [t('Scénario'), data?.writers],
                  [t('Studios'), data?.studios],
                  [t('Genres'), item.genres],
                ].map(([label, values]) =>
                  Array.isArray(values) && values.length ? (
                    <div key={String(label)}>
                      <dt>{label}</dt>
                      <dd>{values.join(', ')}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
            )}
            {!!data?.people.length && (
              <MediaRail
                title={t('Distribution & équipe')}
                kind="person"
                count={data.people.length}
              >
                {data.people.map((person, index) => {
                  const personId = person.id
                  const browse =
                    personId && (enabled || loadRelatedPage)
                      ? () =>
                          openBrowser({
                            id: personId,
                            title: person.name,
                            type: 'person',
                          })
                      : undefined
                  return (
                    <ArtworkPreview
                      key={personId ?? index}
                      title={person.name}
                      wide={false}
                      onSelect={browse}
                      triggerOverlay={
                        <div className="detail-card-caption">
                          <span className="detail-card-caption-title">
                            {person.name}
                          </span>
                        </div>
                      }
                      artwork={
                        <MediaArtwork
                          source={person.image}
                          session={session}
                          width={400}
                          fallback={<Users size={36} />}
                        />
                      }
                    >
                      <h4 className="artwork-preview-title">{person.name}</h4>
                      {person.role && (
                        <p className="detail-preview-meta">{person.role}</p>
                      )}
                      {browse && (
                        <button
                          className="detail-preview-action glass-control"
                          data-preview-select
                          onClick={browse}
                        >
                          {t('Dans votre bibliothèque')}
                        </button>
                      )}
                    </ArtworkPreview>
                  )
                })}
              </MediaRail>
            )}
            {browsing && (
              <div ref={browser} tabIndex={-1} className="detail-browser">
                <div className="detail-section-heading">
                  <h3>
                    {browsing.type === 'person' ? t('Avec') + ' ' : ''}
                    {browsing.title}
                  </h3>
                  <Tooltip>
                    <button
                      className="glass-control"
                      aria-label={t('Fermer cette sélection')}
                      onClick={() => {
                        collectionRequest.current?.abort()
                        returnTo.current = browsing.opener
                        setBrowsing(undefined)
                      }}
                    >
                      <X size={18} />
                    </button>
                  </Tooltip>
                </div>
                {actionError && (
                  <p role="alert" className="detail-error">
                    {localizeText(t, actionError)}
                  </p>
                )}
                {members.isPending ? (
                  <p role="status">{t('Chargement des titres…')}</p>
                ) : members.isError ? (
                  <p role="alert">
                    {t('Impossible de charger les titres.')}{' '}
                    <button onClick={() => void members.refetch()}>
                      {t('Réessayer')}
                    </button>
                  </p>
                ) : (
                  <>
                    {browsing.type === 'collection' &&
                      onPlay &&
                      memberItems.length > 0 && (
                        <button
                          className="home-primary"
                          disabled={!!pending}
                          data-artwork-open="player"
                          onClick={(event) =>
                            void playCollection(event.currentTarget)
                          }
                        >
                          <Play size={16} />
                          {pending === 'collection'
                            ? t('Préparation…')
                            : t('Lire la collection')}
                        </button>
                      )}
                    <MediaRail
                      title={t('Dans votre bibliothèque')}
                      count={members.data?.pages[0]?.total}
                    >
                      {memberItems.map((entry) => (
                        <MediaTile
                          key={entry.id}
                          item={entry}
                          session={session}
                          userId={userId}
                          onSelect={navigate}
                          onPlay={onPlay}
                          onFavorite={onFavorite}
                          onWatched={onWatched}
                        />
                      ))}
                    </MediaRail>
                    {!memberItems.length && (
                      <p className="detail-status">
                        {t('Aucun titre accessible.')}
                      </p>
                    )}
                    {members.hasNextPage && (
                      <button
                        className="glass-control"
                        disabled={members.isFetchingNextPage}
                        onClick={() => void members.fetchNextPage()}
                      >
                        {members.isFetchingNextPage
                          ? t('Chargement…')
                          : t('Afficher plus de titres')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {showRelated && (
          <div id="detail-related">
            {!!related?.collections.length && (
              <MediaRail
                title={t('Collections')}
                count={related.collections.length}
              >
                {related.collections.map((collection) => {
                  const poster = collection.poster ?? collection.item?.poster
                  const backdrop = collection.item?.backdrop
                  const browse =
                    enabled || loadRelatedPage
                      ? () =>
                          openBrowser({
                            id: collection.id,
                            title: collection.title,
                            type: 'collection',
                          })
                      : undefined
                  return (
                    <ArtworkPreview
                      key={collection.id}
                      title={collection.title}
                      cinematic
                      titleLogo={collection.item?.logo}
                      session={session}
                      headingLevel={4}
                      wide={false}
                      onSelect={browse}
                      triggerOverlay={
                        <div className="detail-card-caption">
                          <span className="detail-card-caption-title">
                            {collection.title}
                          </span>
                          {collection.count != null && (
                            <span className="detail-card-caption-meta">
                              {t(
                                pluralCategory(locale, collection.count) ===
                                  'one'
                                  ? '{count} titre'
                                  : '{count} titres',
                                { count: collection.count },
                              )}
                            </span>
                          )}
                        </div>
                      }
                      artwork={
                        <MediaArtwork
                          source={poster}
                          session={session}
                          width={420}
                        />
                      }
                      previewImage={{
                        source: backdrop ?? poster,
                        matchesCover: !backdrop || backdrop === poster,
                        compactWidth: backdrop ? 600 : 420,
                      }}
                    >
                      {collection.item && (
                        <div className="detail-collection-actions">
                          {(['favorite', 'watched'] as const).map((kind) => {
                            const callback =
                              kind === 'favorite' ? onFavorite : onWatched
                            if (!callback) return null
                            const value =
                              collectionPatches[collection.id]?.[kind] ??
                              collection.item?.[kind] ??
                              false
                            return (
                              <Tooltip key={kind}>
                                <button
                                  key={kind}
                                  className="glass-control"
                                  aria-pressed={value}
                                  disabled={!!pending}
                                  aria-label={t('{action}\u00A0: {title}', {
                                    action:
                                      kind === 'favorite'
                                        ? value
                                          ? t('Retirer des favoris')
                                          : t('Ajouter aux favoris')
                                        : value
                                          ? t('Marquer comme non vu')
                                          : t('Marquer comme vu'),
                                    title: collection.title,
                                  })}
                                  onClick={async () => {
                                    setPending('collection-action')
                                    setActionError('')
                                    try {
                                      await update(
                                        collection.item!,
                                        kind,
                                        !value,
                                      )
                                    } catch {
                                      setActionError(
                                        'La modification n’a pas été enregistrée. Réessayez.',
                                      )
                                    } finally {
                                      setPending('')
                                    }
                                  }}
                                >
                                  {kind === 'favorite' ? (
                                    <Heart
                                      size={16}
                                      fill={value ? 'currentColor' : 'none'}
                                    />
                                  ) : (
                                    <Check size={16} />
                                  )}
                                </button>
                              </Tooltip>
                            )
                          })}
                          {onPlay && (
                            <Tooltip>
                              <button
                                className="glass-control"
                                disabled={!!pending}
                                aria-label={t(
                                  'Lire la collection\u00A0: {title}',
                                  {
                                    title: collection.title,
                                  },
                                )}
                                data-artwork-open="player"
                                onClick={(event) =>
                                  void playCollection(
                                    event.currentTarget,
                                    collection.id,
                                  )
                                }
                              >
                                <Play size={16} />
                              </button>
                            </Tooltip>
                          )}
                          {browse && (
                            <details className="detail-card-menu">
                              <Tooltip>
                                <summary
                                  aria-label={t(
                                    'Plus d’actions\u00A0: {title}',
                                    {
                                      title: collection.title,
                                    },
                                  )}
                                >
                                  <MoreHorizontal size={16} />
                                </summary>
                              </Tooltip>
                              <div>
                                <button data-preview-select onClick={browse}>
                                  {t('Parcourir la collection')}
                                </button>
                              </div>
                            </details>
                          )}
                        </div>
                      )}
                      {!collection.item && browse && (
                        <button
                          data-preview-select
                          className="detail-preview-action glass-control"
                          onClick={browse}
                        >
                          {t('Parcourir la collection')}
                        </button>
                      )}
                      <div className="detail-preview-meta">
                        <Layers size={14} aria-hidden="true" />
                        <span>
                          {collection.count == null
                            ? t('Collection')
                            : t(
                                pluralCategory(locale, collection.count) ===
                                  'one'
                                  ? '{count} titre'
                                  : '{count} titres',
                                { count: collection.count },
                              )}
                        </span>
                        {collection.item?.year && (
                          <span>{collection.item.year}</span>
                        )}
                        {!!collection.item?.audioLanguages?.length && (
                          <AudioLanguages
                            languages={collection.item.audioLanguages}
                          />
                        )}
                      </div>
                    </ArtworkPreview>
                  )
                })}
              </MediaRail>
            )}
            {!!related?.similar.length && (
              <MediaRail
                title={t('Plus de ce genre')}
                count={related.similar.length}
              >
                {related.similar.map((entry) => (
                  <div key={entry.id} className="detail-related-card">
                    <MediaTile
                      item={entry}
                      session={session}
                      userId={userId}
                      onSelect={navigate}
                      onPlay={onPlay}
                      onFavorite={
                        onFavorite
                          ? (i, v) => update(i, 'favorite', v)
                          : undefined
                      }
                      onWatched={
                        onWatched
                          ? (i, v) => update(i, 'watched', v)
                          : undefined
                      }
                      footerAction={
                        (onSelect || onPlay) && (
                          <details className="detail-card-menu">
                            <Tooltip>
                              <summary
                                aria-label={t('Plus d’actions pour {title}', {
                                  title: entry.title,
                                })}
                              >
                                <MoreHorizontal size={18} />
                              </summary>
                            </Tooltip>
                            <div>
                              {onSelect && (
                                <button
                                  data-artwork-open="details"
                                  onClick={(event) =>
                                    navigateArtwork(
                                      event.currentTarget,
                                      'details',
                                      () => onSelect(entry),
                                    )
                                  }
                                >
                                  {t('Voir la fiche')}
                                </button>
                              )}
                              {onPlay && (
                                <button
                                  data-artwork-open="player"
                                  onClick={(event) =>
                                    navigateArtwork(
                                      event.currentTarget,
                                      'player',
                                      () => onPlay(entry, false),
                                    )
                                  }
                                >
                                  {t('Lire depuis le début')}
                                </button>
                              )}
                            </div>
                          </details>
                        )
                      }
                    />
                  </div>
                ))}
              </MediaRail>
            )}
            {enabled && relations.isPending && (
              <p role="status" className="detail-status">
                {t('Chargement des titres associés…')}
              </p>
            )}
            {!!related?.errors.length && (
              <p role="alert" className="detail-status">
                {related.errors
                  .map((message) =>
                    localizeText(
                      t,
                      message,
                      'Impossible de charger les titres.',
                    ),
                  )
                  .join(' ')}{' '}
                <button onClick={() => void relations.refetch()}>
                  {t('Réessayer')}
                </button>
              </p>
            )}
          </div>
        )}
        {showReviews && (
          <MediaReviews
            reviews={reviewsData ?? reviews.data}
            reviewsLoading={enabled && reviews.isPending}
            reviewsError={reviews.isError}
            onRetryReviews={() => void reviews.refetch()}
            page={page}
            onPage={setPage}
            initialEditing={reviewRequested}
            onSave={
              session
                ? async (content, rating) => {
                    await mediaRequest(session, summary.id + '/review', {
                      method: 'PUT',
                      body: { content, rating },
                    })
                    await queryClient.invalidateQueries({
                      queryKey: [...key, 'reviews'],
                    })
                  }
                : undefined
            }
            onDelete={
              session
                ? async () => {
                    await mediaRequest(session, summary.id + '/review', {
                      method: 'DELETE',
                    })
                    await queryClient.invalidateQueries({
                      queryKey: [...key, 'reviews'],
                    })
                  }
                : undefined
            }
          />
        )}
        {session && !showReviews && !reviews.isPending && (
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setReviewRequested(true)}
            >
              {t('Écrire un avis')}
            </Button>
          </div>
        )}
        {showProviders && (
          <MediaProviders
            providers={providersData ?? providers.data}
            providerLoading={
              enabled && (providers.isPending || providers.isPlaceholderData)
            }
            providerError={providers.isError}
            onRetryProviders={() => void providers.refetch()}
            region={region}
            onRegion={(value) => {
              setRegion(value)
              try {
                localStorage.setItem(
                  'hollyfilms-region-' + (userId ?? 'preview'),
                  value,
                )
              } catch {
                /* Storage may be disabled. */
              }
            }}
          />
        )}
        <footer className="detail-attribution">
          <details>
            <summary>{t('Sources et crédits')}</summary>
            <p>
              {t(
                'Votre serveur fournit les fiches de la bibliothèque. TMDB fournit les traductions, les visuels localisés et les critiques externes. Les disponibilités viennent de JustWatch via TMDB.',
              )}
            </p>
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                className="detail-tmdb-logo"
                src="/tmdb.svg"
                alt="TMDB"
                width="185"
                height="133"
              />
            </a>
            <p>
              {t(
                'Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.',
              )}
            </p>
          </details>
        </footer>
      </div>
    </>
  )
  return (
    <>
      <motion.div
        className="media-dialog-backdrop"
        aria-hidden="true"
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{
          opacity: 0,
          transition: {
            duration:
              reduced || (sharedEntrance && !cardFrame) ? 0 : duration.micro,
            ease: ease.in,
          },
        }}
        transition={{ duration: reduced ? 0 : duration.panel, ease: ease.out }}
      />
      <motion.dialog
        initial={sharedEntrance ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{
          opacity: 0,
          y: reduced || sharedEntrance ? 0 : 6,
          transition: {
            duration:
              reduced || sharedEntrance || cardFrame ? 0 : duration.micro,
            ease: ease.in,
          },
        }}
        transition={{ duration: reduced ? 0 : duration.panel, ease: ease.out }}
        inert={!present}
        aria-hidden={!present}
        data-present={present}
        data-phase={present ? 'opening' : 'closing'}
        onAnimationComplete={() => {
          if (present && scope.current?.open)
            scope.current.setAttribute('data-phase', 'open')
        }}
        ref={scope}
        className="media-dialog glass-panel"
        data-motion={reduced ? 'reduced' : 'full'}
        data-media-id={summary.id}
        data-card-dialog={cardFrame ? true : undefined}
        aria-labelledby="media-detail-title"
        onCancel={(event) => {
          if (event.defaultPrevented) return
          event.preventDefault()
          void close()
        }}
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            const menu = event.currentTarget.querySelector<HTMLDetailsElement>(
              '.detail-card-menu[open]',
            )
            if (menu) {
              menu.open = false
              event.preventDefault()
              event.stopPropagation()
            } else {
              event.preventDefault()
              void close()
            }
          }
        }}
        onPointerDown={(event) => {
          outside.current =
            event.button === 0 &&
            event.target === event.currentTarget &&
            isOutside(event.clientX, event.clientY)
        }}
        onPointerCancel={() => {
          outside.current = false
        }}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('.detail-card-menu'))
            event.currentTarget
              .querySelectorAll<HTMLDetailsElement>('.detail-card-menu[open]')
              .forEach((menu) => {
                menu.open = false
              })
          const dismiss =
            outside.current &&
            event.target === event.currentTarget &&
            isOutside(event.clientX, event.clientY)
          outside.current = false
          if (dismiss) void close()
        }}
      >
        {cardFrame
          ? present
            ? createPortal(
                <div className="artwork-card-details">{contents}</div>,
                cardFrame,
              )
            : null
          : contents}
      </motion.dialog>
    </>
  )
}
