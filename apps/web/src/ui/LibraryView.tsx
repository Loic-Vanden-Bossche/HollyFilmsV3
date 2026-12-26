import { usePerformanceReducedMotion as useReducedMotion } from '../performance/PerformanceProvider.tsx'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { formatNumber, localizeText, pluralCategory } from '../i18n/messages.ts'
import { useMediaLocalization } from '../MediaLocalizations.tsx'
import { AlertBanner } from './AlertBanner.tsx'
import { Button } from './Button.tsx'
import { EmptyState } from './EmptyState.tsx'
import { Select } from './Select.tsx'
import { Skeleton } from './Skeleton.tsx'
import { motion, useIsPresent } from 'motion/react'
import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Film,
  Heart,
  Layers3,
  Play,
  Tv,
  RotateCcw,
  ListFilter,
} from 'lucide-react'
import type {
  CollectionItem,
  LibraryFilter,
  LibrarySort,
  MediaItem,
} from '@hollyfilms/shared/library'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { MediaArtwork } from './MediaArtwork.tsx'
import {
  artworkIdentity,
  useArtworkNavigation,
} from './artwork-hero-context.ts'
import { ArtworkPreview } from './ArtworkPreview.tsx'
import { ArtworkWatermark } from './ArtworkWatermark.tsx'
import { CardVideoPreview } from './CardVideoPreview.tsx'
import { useBackdropWidth } from './use-backdrop-width.ts'
import { useEffectActivity } from '../components/reactbits/policy.ts'
import { formatDuration } from '../format-duration.ts'
import { MediaTile } from './MediaTile.tsx'
import { HorizontalRail } from './HorizontalRail.tsx'
import { VirtualMediaGrid, CatalogueLoadTrigger } from './VirtualMediaGrid.tsx'
import { distance, duration, ease, staggerDelay } from '../motion/tokens.ts'
import './library-pages.css'

export type LibraryFooterProps = {
  page: Exclude<LibraryFilter, 'all'>
}

export function LibraryFooter({ page }: LibraryFooterProps) {
  const { t } = useI18n()
  return (
    <footer className="library-footer">
      <span>
        HOLLYFILMS <strong>3.0</strong>
      </span>
      <span>
        {page === 'favorites'
          ? t('VOTRE SÉLECTION')
          : page === 'movies'
            ? t('FILMS')
            : page === 'series'
              ? t('SÉRIES')
              : t('COLLECTIONS')}
      </span>
    </footer>
  )
}

export type LibraryViewProps = {
  page: Exclude<LibraryFilter, 'all'>
  hideFooter?: boolean
  items: MediaItem[]
  collections?: CollectionItem[]
  collectionId?: string
  collection?: CollectionItem
  resumeItems: MediaItem[]
  state: 'loading' | 'error' | 'ready'
  total: number
  sort?: LibrarySort
  genre?: string
  unwatched?: boolean
  uhd?: boolean
  decade?: number
  availableGenres?: string[]
  availableDecades?: number[]
  updatingOrder?: boolean
  search?: string
  session?: JellyfinSession
  userId?: string
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: boolean
  paused?: boolean
  onSort?: (sort: LibrarySort) => void
  onGenre?: (genre?: string) => void
  onUnwatched?: (unwatched: boolean) => void
  onUhd?: (uhd: boolean) => void
  onDecade?: (decade?: number) => void
  onResetFilters?: () => void
  onCollection?: (id?: string) => void
  onNavigate: (page: LibraryFilter) => void
  onSelect: (item: MediaItem) => void
  onPlay?: (item: MediaItem, resume: boolean) => void
  onFavorite?: (item: MediaItem, favorite: boolean) => Promise<boolean>
  onWatched?: (item: MediaItem, watched: boolean) => Promise<boolean>
  onLoadMore: () => void
  onRetry: () => void
}

export function LibraryView({
  page,
  hideFooter = false,
  items,
  collections = [],
  collectionId,
  collection,
  resumeItems,
  state,
  total,
  sort = 'recent',
  genre,
  unwatched = false,
  uhd = false,
  decade,
  availableGenres,
  availableDecades,
  updatingOrder = false,
  search = '',
  session,
  userId,
  hasMore,
  loadingMore,
  loadMoreError,
  paused,
  onSort,
  onGenre,
  onUnwatched,
  onUhd,
  onDecade,
  onResetFilters,
  onCollection,
  onNavigate,
  onSelect,
  onPlay,
  onFavorite,
  onWatched,
  onLoadMore,
  onRetry,
}: LibraryViewProps) {
  const { t, locale } = useI18n()
  const navigateArtwork = useArtworkNavigation()
  const reduced = useReducedMotion()
  const present = useIsPresent()
  const original = items.find((item) => item.backdrop) ?? items[0]
  const localize = useMediaLocalization()
  const featured = original && localize(original)
  const collectionIndex = page === 'collections' && !collectionId
  const ready = state === 'ready'
  const hasActiveFilters = Boolean(genre || unwatched || uhd || decade != null)
  const showTotalCount =
    ready && !(hasActiveFilters && (hasMore || loadingMore || updatingOrder))
  const currentCount = collectionIndex ? collections.length : items.length
  const genreOptions = [
    ...new Set([
      ...(availableGenres ?? []),
      ...items.flatMap((entry) => entry.genres),
      ...(genre ? [genre] : []),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, locale))
  const decadeOptions = [
    ...new Set([
      2020,
      2010,
      2000,
      1990,
      1980,
      ...(availableDecades ?? []),
      ...items.flatMap((entry) =>
        entry.year && entry.year >= 1880
          ? [Math.floor(entry.year / 10) * 10]
          : [],
      ),
      ...(decade != null ? [decade] : []),
    ]),
  ].sort((a, b) => b - a)
  const episodes = resumeItems
    .filter((item) => item.kind === 'Épisode')
    .slice(0, 6)
  const reveal = (delay = 0) => ({
    initial: { opacity: 0, y: reduced ? 0 : distance.panel },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduced ? 0 : duration.scene,
      delay: reduced ? 0 : Math.min(delay, staggerDelay(4)),
      ease: ease.out,
    },
  })
  const seriesFeature = featured && page === 'series' && (
    <motion.div className="library-series-feature" {...reveal(0.12)}>
      <ArtworkPreview
        title={featured.title}
        presentation="cinema"
        watermark={<ArtworkWatermark />}
        titleLogo={featured.logo}
        session={session}
        headingLevel={2}
        selectLabel={featured.title}
        mediaId={featured.id}
        hoverVideo={
          session &&
          userId && (
            <CardVideoPreview
              key={featured.id}
              item={featured}
              session={session}
              userId={userId}
            />
          )
        }
        triggerClassName="media-tile-select"
        wide
        onSelect={() => onSelect(original ?? featured)}
        artwork={
          <MediaArtwork
            source={featured.backdrop ?? featured.poster}
            session={session}
            width={960}
            eager
          />
        }
        previewImage={{
          source: featured.backdrop ?? featured.poster,
          matchesCover: true,
          compactWidth: 960,
        }}
      >
        <div className="library-featured-copy">
          <div className="library-feature-actions">
            <Button
              variant="secondary"
              size="sm"
              className="library-outline-button"
              data-artwork-open="details"
              onClick={(event) =>
                navigateArtwork(event.currentTarget, 'details', () =>
                  onSelect(original ?? featured),
                )
              }
            >
              {t('Voir la fiche')} <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          </div>
          <small>
            {t(featured.kind)}
            {featured.year && ` · ${featured.year}`}
          </small>
          {featured.overview && <p>{featured.overview}</p>}
        </div>
      </ArtworkPreview>
    </motion.div>
  )
  const gridTitle = collectionId
    ? t('Dans cette collection')
    : page === 'favorites'
      ? t('Votre sélection')
      : page === 'movies'
        ? t('Tous les films')
        : page === 'series'
          ? t('Toutes les séries')
          : t('Toutes les collections')
  return (
    <div className={`library-view library-view-${page}`}>
      {page === 'favorites' && (
        <div className="library-favorites-intro">
          <div className="library-page-heading">
            <motion.p className="library-kicker" {...reveal()}>
              <Heart size={15} /> {t('VOTRE SÉLECTION PERSONNELLE')}
            </motion.p>
            <motion.h1 {...reveal(0.05)}>
              {t('Vos favoris')}
              {locale !== 'zh-Hans' && (
                <span className="heading-accent-dot" aria-hidden="true">
                  .
                </span>
              )}
            </motion.h1>
            <motion.p className="library-lead" {...reveal(0.1)}>
              {t('Les films et séries que vous avez gardés à portée de main.')}
            </motion.p>
            {showTotalCount && (
              <motion.span className="library-total" {...reveal(0.15)}>
                <strong>{formatNumber(locale, total)}</strong>{' '}
                {pluralCategory(locale, total) === 'one'
                  ? t('titre enregistré')
                  : t('titres enregistrés')}
              </motion.span>
            )}
          </div>
          <motion.div
            className="library-favorite-art"
            aria-hidden="true"
            {...reveal(0.1)}
          >
            {items
              .slice(0, 3)
              .map(localize)
              .map((item, i) => (
                <div
                  key={item.id}
                  style={{ '--poster-order': i } as CSSProperties}
                >
                  <MediaArtwork
                    source={item.poster ?? item.backdrop}
                    session={session}
                    width={400}
                  />
                </div>
              ))}
            {!items.length && <Heart size={100} strokeWidth={0.6} />}
          </motion.div>
        </div>
      )}

      {page === 'movies' && (
        <MoviesIntro
          featured={original}
          count={showTotalCount ? total : undefined}
          session={session}
          userId={userId}
          paused={paused || !present}
          onPlay={onPlay}
          onSelect={onSelect}
        />
      )}

      {page === 'series' && (
        <>
          <div className="library-series-intro">
            <div className="library-page-heading">
              <motion.p className="library-kicker" {...reveal()}>
                <Tv size={15} /> {t('ÉPISODE APRÈS ÉPISODE')}
              </motion.p>
              <motion.h1 {...reveal(0.05)}>
                {t('Les séries')}
                {locale !== 'zh-Hans' && (
                  <span className="heading-accent-dot" aria-hidden="true">
                    .
                  </span>
                )}
              </motion.h1>
              <motion.p className="library-lead" {...reveal(0.1)}>
                {t('Retrouvez vos séries et reprenez là où vous en étiez.')}
              </motion.p>
              {showTotalCount && (
                <motion.span className="library-total" {...reveal(0.15)}>
                  <strong>{formatNumber(locale, total)}</strong>{' '}
                  {pluralCategory(locale, total) === 'one'
                    ? t('série disponible')
                    : t('séries disponibles')}
                </motion.span>
              )}
            </div>
            {seriesFeature}
          </div>
          {episodes.length > 0 && (
            <motion.section
              className="library-episodes"
              aria-labelledby="series-resume-title"
              {...reveal(0.18)}
            >
              <div className="library-section-heading">
                <div>
                  <p className="library-kicker">{t('EN COURS')}</p>
                  <h2 id="series-resume-title">{t('Reprendre un épisode')}</h2>
                </div>
                <span>{t('{count} en cours', { count: episodes.length })}</span>
              </div>
              <HorizontalRail
                trackClassName="library-episode-rail"
                previousLabel={t('Titres en cours précédents')}
                nextLabel={t('Titres en cours suivants')}
              >
                {episodes.map((item) => (
                  <MediaTile
                    key={item.id}
                    item={item}
                    session={session}
                    userId={userId}
                    wide
                    onSelect={onSelect}
                    onPlay={onPlay}
                    onFavorite={onFavorite}
                    onWatched={onWatched}
                  />
                ))}
              </HorizontalRail>
            </motion.section>
          )}
        </>
      )}

      {page === 'collections' && (
        <div
          className={`library-collections-intro ${collectionId ? 'is-collection' : ''}`}
        >
          {collectionId && collection?.backdrop && (
            <div className="library-collection-backdrop" aria-hidden="true">
              <MediaArtwork
                source={collection.backdrop}
                session={session}
                width={1600}
                eager
              />
            </div>
          )}
          <div className="library-page-heading">
            {collectionId && (
              <Button
                variant="ghost"
                size="sm"
                className="library-back-button"
                onClick={() => onCollection?.()}
              >
                <ArrowLeft size={16} aria-hidden="true" />{' '}
                {t('Toutes les collections')}
              </Button>
            )}
            <motion.p className="library-kicker" {...reveal()}>
              <Layers3 size={16} />{' '}
              {collectionId ? t('LA COLLECTION') : t('VOTRE BIBLIOTHÈQUE')}
            </motion.p>
            <motion.h1 {...reveal(0.05)}>
              {collectionId
                ? (collection?.title ?? t('Collection'))
                : search.trim()
                  ? t('Collections trouvées')
                  : t('Les collections')}
              {locale !== 'zh-Hans' && (
                <span className="heading-accent-dot" aria-hidden="true">
                  .
                </span>
              )}
            </motion.h1>
            <motion.p className="library-lead" {...reveal(0.1)}>
              {collectionId
                ? collection?.overview
                : search.trim()
                  ? t('Résultats pour «\u00A0{query}\u00A0»', {
                      query: search.trim(),
                    })
                  : t('Sagas, trilogies et univers réunis au même endroit.')}
            </motion.p>
            {ready && (
              <motion.span className="library-total" {...reveal(0.15)}>
                <strong>{formatNumber(locale, total)}</strong>{' '}
                {collectionId
                  ? pluralCategory(locale, total) === 'one'
                    ? t('titre')
                    : t('titres')
                  : pluralCategory(locale, total) === 'one'
                    ? t('collection')
                    : t('collections')}
              </motion.span>
            )}
          </div>
          {!collectionId && (
            <div className="library-collection-emblem" aria-hidden="true">
              <Layers3 size={90} strokeWidth={0.7} />
              <span>{t('HOLLYFILMS / COLLECTIONS')}</span>
            </div>
          )}
        </div>
      )}

      <section
        className="library-browse"
        aria-labelledby="library-grid-title"
        aria-busy={state === 'loading' || updatingOrder}
      >
        <motion.div className="library-section-heading" {...reveal(0.14)}>
          <div>
            <p className="library-kicker">
              {page === 'favorites'
                ? t('VOS FAVORIS')
                : collectionIndex
                  ? t('LES UNIVERS DE LA BIBLIOTHÈQUE')
                  : t('EXPLORER')}
            </p>
            <h2 id="library-grid-title">{gridTitle}</h2>
          </div>
          {!collectionIndex ? (
            <div className="library-controls">
              <div
                className="library-filters"
                role="group"
                aria-label={t('Filtres de la bibliothèque')}
              >
                <label className="library-filter-field">
                  <span className="sr-only">{t('Genre')}</span>
                  <Select
                    aria-label={t('Genre')}
                    value={genre ?? ''}
                    onValueChange={(value) => onGenre?.(value || undefined)}
                  >
                    <option value="">{t('Tous les genres')}</option>
                    {genreOptions.map((entry) => (
                      <option key={entry} value={entry}>
                        {localizeText(t, entry)}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="library-filter-field">
                  <span className="sr-only">{t('Décennie')}</span>
                  <Select
                    aria-label={t('Décennie')}
                    value={decade != null ? String(decade) : ''}
                    onValueChange={(value) =>
                      onDecade?.(value ? Number(value) : undefined)
                    }
                  >
                    <option value="">{t('Toutes les décennies')}</option>
                    {decadeOptions.map((value) => (
                      <option key={value} value={String(value)}>
                        {t('Années {decade}', { decade: String(value) })}
                      </option>
                    ))}
                  </Select>
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant={unwatched ? 'primary' : 'secondary'}
                  aria-pressed={Boolean(unwatched)}
                  onClick={() => onUnwatched?.(!unwatched)}
                >
                  {t('Non vus')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={uhd ? 'primary' : 'secondary'}
                  aria-pressed={Boolean(uhd)}
                  onClick={() => onUhd?.(!uhd)}
                >
                  {t('4K')}
                </Button>
                {hasActiveFilters && onResetFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={onResetFilters}
                  >
                    {t('Réinitialiser les filtres')}
                  </Button>
                )}
              </div>
              {onSort ? (
                <label className="library-sort" data-updating={updatingOrder}>
                  {updatingOrder && (
                    <span className="sr-only" role="status">
                      {t('Chargement des titres…')}
                    </span>
                  )}
                  <ListFilter size={16} />
                  <span className="sr-only">{t('Trier les titres')}</span>
                  <Select
                    aria-label={t('Trier les titres')}
                    value={sort}
                    onValueChange={(value) => onSort(value as LibrarySort)}
                  >
                    <option value="recent">{t('Ajouts récents')}</option>
                    <option value="title">{t('Titre A–Z')}</option>
                    <option value="rating">{t('Mieux notés')}</option>
                    <option value="year">{t('Année de sortie')}</option>
                  </Select>
                </label>
              ) : (
                <span className="library-sort-caption">
                  {t('Ajouts récents')}
                </span>
              )}
            </div>
          ) : (
            <span className="library-sort-caption">
              {t('Classées de A à Z')}
            </span>
          )}
        </motion.div>
        {state === 'loading' ||
        (!currentCount && (loadingMore || updatingOrder)) ? (
          <div className="library-loading" role="status">
            <span>
              {t(
                collectionIndex
                  ? 'Chargement des collections…'
                  : 'Chargement des titres…',
              )}
            </span>
            <div
              className={collectionIndex ? 'collection-gallery' : 'home-grid'}
              aria-hidden="true"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton
                  key={i}
                  variant={collectionIndex ? 'backdrop' : 'poster'}
                />
              ))}
            </div>
          </div>
        ) : state === 'error' ? (
          <EmptyState
            role="alert"
            headingAs="h3"
            icon={<RotateCcw size={30} />}
            title={t('Chargement indisponible')}
            description={t('Votre bibliothèque n’a pas pu être chargée.')}
            action={
              <Button variant="primary" onClick={onRetry}>
                {t('Réessayer')}
              </Button>
            }
          />
        ) : !currentCount && hasMore ? (
          <div className="library-more-pending">
            {loadMoreError && (
              <AlertBanner
                tone="error"
                className="my-6"
                title={t('La suite n’a pas pu être chargée.')}
              />
            )}
            <Button
              variant="secondary"
              className="home-more"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              {loadMoreError
                ? t('Réessayer')
                : collectionIndex
                  ? t('Afficher plus de collections')
                  : t('Afficher plus de titres')}
              <ArrowUpRight size={17} aria-hidden="true" />
            </Button>
          </div>
        ) : !currentCount ? (
          <motion.div role="status" {...reveal()}>
            <EmptyState
              role="status"
              headingAs="h3"
              icon={
                page === 'favorites' ? (
                  <Heart size={32} />
                ) : collectionIndex ? (
                  <Layers3 size={32} />
                ) : (
                  <Film size={32} />
                )
              }
              title={
                hasActiveFilters
                  ? t('Aucun titre ne correspond aux filtres.')
                  : page === 'favorites'
                    ? t('Vos prochains coups de cœur vous attendent.')
                    : search.trim()
                      ? t('Aucune collection ne correspond.')
                      : collectionIndex
                        ? t('Aucune collection pour le moment.')
                        : collectionId
                          ? t('Cette collection est vide.')
                          : t('Aucun titre pour le moment.')
              }
              description={
                hasActiveFilters
                  ? t(
                      'Modifiez ou réinitialisez les filtres pour afficher d’autres titres.',
                    )
                  : page === 'favorites'
                    ? t(
                        'Utilisez le cœur sur un film ou une série pour le retrouver ici.',
                      )
                    : collectionIndex
                      ? t(
                          'Les collections accessibles avec votre compte apparaîtront ici.',
                        )
                      : t(
                          'Les titres accessibles avec votre compte apparaîtront ici.',
                        )
              }
              action={
                hasActiveFilters && onResetFilters ? (
                  <Button variant="primary" onClick={onResetFilters}>
                    {t('Réinitialiser les filtres')}
                  </Button>
                ) : page === 'favorites' ? (
                  <Button
                    variant="primary"
                    onClick={() => onNavigate('movies')}
                  >
                    {t('Explorer les films')}{' '}
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </Button>
                ) : undefined
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={collectionIndex ? 'collection-results' : 'media-results'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduced ? 0 : duration.scene }}
          >
            {collectionIndex ? (
              <div className="collection-gallery">
                {collections.map((item, index) => {
                  const countLabel =
                    item.count == null
                      ? t('COLLECTION')
                      : `${t('COLLECTION')} · ${formatNumber(locale, item.count)} ${pluralCategory(locale, item.count) === 'one' ? t('TITRE') : t('TITRES')}`
                  return (
                    <motion.div
                      key={item.id}
                      data-collection-id={item.id}
                      initial={
                        reduced ? false : { opacity: 0, y: distance.panel }
                      }
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: '80px' }}
                      transition={{
                        duration: reduced ? 0 : duration.scene,
                        delay: reduced ? 0 : staggerDelay(index % 4),
                        ease: ease.out,
                      }}
                    >
                      <ArtworkPreview
                        className="collection-card"
                        triggerClassName="collection-trigger"
                        title={item.title}
                        cinematic
                        titleLogo={item.logo}
                        session={session}
                        selectLabel={item.title}
                        wide
                        artwork={
                          <MediaArtwork
                            source={item.backdrop ?? item.poster}
                            session={session}
                            width={720}
                          />
                        }
                        triggerOverlay={
                          <div
                            className="collection-card-cover"
                            data-reduced-motion={reduced || undefined}
                          >
                            {item.poster && (
                              <MediaArtwork
                                className="collection-card-poster"
                                source={item.poster}
                                session={session}
                                width={400}
                              />
                            )}
                            <div className="collection-card-copy">
                              <small>{countLabel}</small>
                              <h3>{item.title}</h3>
                              <span aria-hidden="true">
                                {t('Explorer')} <ArrowUpRight size={18} />
                              </span>
                            </div>
                          </div>
                        }
                        previewImage={{
                          source: item.backdrop ?? item.poster,
                          matchesCover: true,
                          compactWidth: 720,
                        }}
                        onSelect={() => onCollection?.(item.id)}
                      >
                        <div className="collection-preview-copy">
                          <Button
                            variant="secondary"
                            size="sm"
                            data-preview-select
                            onClick={() => onCollection?.(item.id)}
                          >
                            {t('Explorer')}{' '}
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </Button>
                          <small>{countLabel}</small>
                          {item.overview && <p>{item.overview}</p>}
                        </div>
                      </ArtworkPreview>
                    </motion.div>
                  )
                })}
              </div>
            ) : (
              <VirtualMediaGrid
                items={items}
                total={total}
                session={session}
                userId={userId}
                onSelect={onSelect}
                onPlay={onPlay}
                onFavorite={onFavorite}
                onWatched={onWatched}
              />
            )}
            <CatalogueLoadTrigger
              count={collectionIndex ? collections.length : items.length}
              hasMore={hasMore}
              loading={loadingMore}
              error={loadMoreError}
              paused={paused || !present}
              onLoadMore={onLoadMore}
            />
            {loadMoreError && (
              <AlertBanner
                tone="error"
                className="my-6"
                title={t('La suite n’a pas pu être chargée.')}
              />
            )}
            {hasMore && (
              <Button
                variant="secondary"
                className="home-more"
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore
                  ? t('Chargement…')
                  : loadMoreError
                    ? t('Réessayer')
                    : collectionIndex
                      ? t('Afficher plus de collections')
                      : t('Afficher plus de titres')}
                <ArrowUpRight size={17} aria-hidden="true" />
              </Button>
            )}
          </motion.div>
        )}
      </section>
      {!hideFooter && <LibraryFooter page={page} />}
    </div>
  )
}

function MoviesIntro({
  featured: original,
  count,
  session,
  userId,
  paused,
  onPlay,
  onSelect,
}: Pick<
  LibraryViewProps,
  'session' | 'userId' | 'paused' | 'onPlay' | 'onSelect'
> & {
  featured?: MediaItem
  count?: number
}) {
  const { t, locale } = useI18n()
  const localize = useMediaLocalization()
  const featured = original && localize(original)
  const navigateArtwork = useArtworkNavigation()
  const backdropWidth = useBackdropWidth()
  const { ref, running, fine, profile } = useEffectActivity(paused)
  const [hovered, setHovered] = useState(false)
  const [previewId, setPreviewId] = useState<string>()
  const featuredId = featured?.id
  const canPreview =
    hovered && running && fine && profile.trailers && !!session && !!userId
  useEffect(() => {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection
    if (!canPreview || !featuredId || connection?.saveData) return
    const timer = setTimeout(() => setPreviewId(featuredId), 650)
    return () => {
      clearTimeout(timer)
      setPreviewId(undefined)
    }
  }, [canPreview, featuredId])
  const landscape = featured?.backdrop ?? featured?.thumb
  const landscapeKey = artworkIdentity(landscape)
  const [failedLandscape, setFailedLandscape] = useState<string>()
  const hasLandscape = Boolean(landscapeKey && landscapeKey !== failedLandscape)
  const artwork = hasLandscape ? landscape : featured?.poster
  return (
    <motion.div
      className="library-movies-intro"
      ref={ref}
      data-featured={featured ? true : undefined}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
    >
      {featured && (
        <div
          className="library-movie-scene"
          data-poster-only={!hasLandscape || undefined}
          aria-hidden="true"
        >
          {artwork && (
            <MediaArtwork
              source={artwork}
              session={session}
              width={hasLandscape ? backdropWidth : 720}
              eager
              onUnavailable={
                hasLandscape
                  ? () => setFailedLandscape(landscapeKey)
                  : undefined
              }
            />
          )}
          {canPreview && previewId === featured.id && session && userId && (
            <CardVideoPreview
              key={featured.id}
              item={featured}
              session={session}
              userId={userId}
            />
          )}
        </div>
      )}
      <div className="library-movie-heading">
        <h1>
          {t('Les films')}
          {locale !== 'zh-Hans' && (
            <span className="heading-accent-dot" aria-hidden="true">
              .
            </span>
          )}
        </h1>
        {count != null && (
          <span className="library-movie-count">
            {formatNumber(locale, count)}{' '}
            {pluralCategory(locale, count) === 'one'
              ? t('film disponible')
              : t('films disponibles')}
          </span>
        )}
      </div>
      {featured && (
        <div className="library-movie-copy" data-media-id={featured.id}>
          <h2 aria-label={featured.title}>
            {featured.logo ? (
              <MediaArtwork
                className="library-movie-logo"
                source={featured.logo}
                session={session}
                reveal="logo"
                width={720}
                eager
                fallback={<span>{featured.title}</span>}
              />
            ) : (
              featured.title
            )}
          </h2>
          <p className="library-movie-meta">
            {[
              featured.year,
              featured.genres[0],
              formatDuration(featured.minutes, t, locale),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {featured.overview && (
            <p className="library-movie-synopsis">{featured.overview}</p>
          )}
          <div className="library-feature-actions">
            {onPlay && (
              <Button
                variant="primary"
                className="home-primary"
                data-artwork-open="player"
                onClick={(event) =>
                  navigateArtwork(event.currentTarget, 'player', () =>
                    onPlay(featured, featured.progress > 0),
                  )
                }
              >
                <Play size={16} fill="currentColor" aria-hidden="true" />{' '}
                {featured.progress > 0 ? t('Reprendre') : t('Lire')}
              </Button>
            )}
            <Button
              variant="secondary"
              className="library-outline-button media-tile-select"
              data-artwork-open="details"
              onClick={(event) =>
                navigateArtwork(event.currentTarget, 'details', () =>
                  onSelect(original ?? featured),
                )
              }
            >
              {t('Voir la fiche')} <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </motion.div>
  )
}
