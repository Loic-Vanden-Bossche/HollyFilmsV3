import { useI18n } from '../i18n/I18nProvider.tsx'
import { formatNumber, pluralCategory } from '../i18n/messages.ts'
import { motion } from 'motion/react'
import { usePerformanceReducedMotion as useReducedMotion } from '../performance/PerformanceProvider.tsx'
import { duration, distance, ease } from '../motion/tokens.ts'
import { ArrowUpRight, Search, RotateCcw } from 'lucide-react'
import { useState, type ComponentProps, type ReactNode } from 'react'
import type { CollectionItem } from '@hollyfilms/shared/library'
import { AlertBanner } from './AlertBanner.tsx'
import { ArtworkPreview } from './ArtworkPreview.tsx'
import { Button } from './Button.tsx'
import { EmptyState } from './EmptyState.tsx'
import { MediaArtwork } from './MediaArtwork.tsx'
import { Skeleton } from './Skeleton.tsx'
import { VirtualMediaGrid, CatalogueLoadTrigger } from './VirtualMediaGrid.tsx'

export type SearchPageData = {
  items: ComponentProps<typeof VirtualMediaGrid>['items']
  total: number
  state: 'loading' | 'ready' | 'error'
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: boolean
  onLoadMore: () => void
  onRetry: () => void
}

export function SearchResults({
  query,
  results,
  paused,
  discovery,
  collections,
  onCollection,
  searchScope,
  currentScopeLabel,
  onSearchScopeChange,
  ...tileProps
}: Omit<ComponentProps<typeof VirtualMediaGrid>, 'items' | 'total'> & {
  query: string
  results: SearchPageData
  paused: boolean
  discovery?: ReactNode
  collections?: CollectionItem[]
  onCollection?: (id?: string) => void
  searchScope?: 'all' | 'current'
  currentScopeLabel?: string
  onSearchScopeChange?: (scope: 'all' | 'current') => void
}) {
  const { t, locale } = useI18n()
  const reduced = useReducedMotion()
  const {
    items,
    state,
    total,
    hasMore,
    loadingMore,
    loadMoreError,
    onLoadMore,
    onRetry,
  } = results
  const searching = Boolean(query.trim())
  const [view, setView] = useState<'all' | 'library' | 'discovery'>('all')
  const [prevSearching, setPrevSearching] = useState(searching)
  if (prevSearching !== searching) {
    setPrevSearching(searching)
    if (!searching) setView('all')
  }
  const matchingCollections = searching ? (collections ?? []) : []
  const displayTotal = total + matchingCollections.length
  const showLibrary = !searching || !discovery || view !== 'discovery'
  const showDiscovery = Boolean(discovery) && (!searching || view !== 'library')
  return (
    <section
      id="home-search-results"
      className="home-content home-search-view"
      aria-label={t('Résultats de recherche')}
      aria-busy={state === 'loading'}
    >
      <motion.div
        className="home-section-header"
        initial={reduced ? false : { opacity: 0.65, y: distance.panel }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : duration.panel, ease: ease.out }}
      >
        <div>
          <p className="home-section-kicker">
            {searching ? t('DANS VOTRE BIBLIOTHÈQUE') : t('À EXPLORER')}
          </p>
          <h1>
            {searching ? t('Résultats') : t('Les ajouts récents')}
            {state === 'ready' && searching && (
              <span>{formatNumber(locale, displayTotal)}</span>
            )}
          </h1>
        </div>
        <p className="home-sort" role="status" aria-live="polite">
          {state === 'loading'
            ? t('Recherche en cours…')
            : state === 'error'
              ? ''
              : searching
                ? t(
                    pluralCategory(locale, displayTotal) === 'one'
                      ? '{count} titre'
                      : '{count} titres',
                    { count: displayTotal },
                  )
                : t('Un titre vous tente\u00A0?')}
        </p>
      </motion.div>
      {searching &&
        (Boolean(discovery) ||
          (onSearchScopeChange &&
            currentScopeLabel &&
            searchScope === 'current')) && (
          <div
            className="search-view-tabs"
            role="group"
            aria-label={t('Afficher les résultats')}
          >
            {Boolean(discovery) && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={view === 'all' ? 'primary' : 'secondary'}
                  aria-pressed={view === 'all'}
                  onClick={() => setView('all')}
                >
                  {t('Tout')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={view === 'library' ? 'primary' : 'secondary'}
                  aria-pressed={view === 'library'}
                  onClick={() => setView('library')}
                >
                  {t('Dans votre bibliothèque')}
                  {state === 'ready' && (
                    <span className="search-view-tabs-count">
                      {formatNumber(locale, displayTotal)}
                    </span>
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={view === 'discovery' ? 'primary' : 'secondary'}
                  aria-pressed={view === 'discovery'}
                  onClick={() => setView('discovery')}
                >
                  {t('Titres à demander')}
                </Button>
              </>
            )}
            {onSearchScopeChange &&
              currentScopeLabel &&
              searchScope === 'current' && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onSearchScopeChange('all')}
                >
                  {t('Tout chercher')}
                </Button>
              )}
          </div>
        )}
      {showLibrary && (
        <motion.div
          key={
            state === 'loading' && (items.length || matchingCollections.length)
              ? 'ready'
              : state
          }
          initial={reduced ? false : { opacity: 0.7 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0 : duration.micro }}
        >
          {state === 'loading' &&
          !items.length &&
          !matchingCollections.length ? (
            <div className="home-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} variant="poster" />
              ))}
            </div>
          ) : state === 'error' ? (
            <EmptyState
              role="alert"
              headingAs="h2"
              icon={<Search size={28} />}
              title={t('La recherche est indisponible.')}
              description={t('Réessayez dans un instant.')}
              action={
                <Button variant="primary" onClick={onRetry}>
                  {t('Réessayer')}
                  <RotateCcw size={16} aria-hidden="true" />
                </Button>
              }
            />
          ) : items.length || matchingCollections.length ? (
            <>
              {matchingCollections.length > 0 && (
                <div className="collection-gallery mb-8">
                  {matchingCollections.map((collection) => {
                    const countLabel =
                      collection.count == null
                        ? t('COLLECTION')
                        : `${t('COLLECTION')} · ${formatNumber(locale, collection.count)} ${pluralCategory(locale, collection.count) === 'one' ? t('TITRE') : t('TITRES')}`
                    return (
                      <div
                        key={collection.id}
                        data-collection-id={collection.id}
                      >
                        <ArtworkPreview
                          className="collection-card"
                          triggerClassName="collection-trigger"
                          title={collection.title}
                          cinematic
                          titleLogo={collection.logo}
                          session={tileProps.session}
                          selectLabel={collection.title}
                          wide
                          artwork={
                            <MediaArtwork
                              source={collection.backdrop ?? collection.poster}
                              session={tileProps.session}
                              width={720}
                            />
                          }
                          triggerOverlay={
                            <div
                              className="collection-card-cover"
                              data-reduced-motion={reduced || undefined}
                            >
                              {collection.poster && (
                                <MediaArtwork
                                  className="collection-card-poster"
                                  source={collection.poster}
                                  session={tileProps.session}
                                  width={400}
                                />
                              )}
                              <div className="collection-card-copy">
                                <small>{countLabel}</small>
                                <h2>{collection.title}</h2>
                                <span aria-hidden="true">
                                  {t('Explorer')} <ArrowUpRight size={18} />
                                </span>
                              </div>
                            </div>
                          }
                          previewImage={{
                            source: collection.backdrop ?? collection.poster,
                            matchesCover: true,
                            compactWidth: 720,
                          }}
                          onSelect={() => onCollection?.(collection.id)}
                        >
                          <div className="collection-preview-copy">
                            <Button
                              variant="secondary"
                              size="sm"
                              data-preview-select
                              onClick={() => onCollection?.(collection.id)}
                            >
                              {t('Explorer')}{' '}
                              <ArrowUpRight size={16} aria-hidden="true" />
                            </Button>
                            <small>{countLabel}</small>
                            {collection.overview && (
                              <p>{collection.overview}</p>
                            )}
                          </div>
                        </ArtworkPreview>
                      </div>
                    )
                  })}
                </div>
              )}
              {items.length > 0 && (
                <>
                  <VirtualMediaGrid
                    {...tileProps}
                    items={items}
                    total={total}
                  />
                  {searching && (
                    <CatalogueLoadTrigger
                      count={items.length}
                      hasMore={hasMore}
                      loading={loadingMore}
                      error={loadMoreError}
                      paused={paused || state !== 'ready'}
                      onLoadMore={onLoadMore}
                    />
                  )}
                  {loadMoreError && (
                    <AlertBanner
                      tone="error"
                      className="my-6"
                      title={t(
                        'La suite des résultats n’a pas pu être chargée.',
                      )}
                    />
                  )}
                  {searching && hasMore && (
                    <Button
                      variant="secondary"
                      className="home-more"
                      onClick={onLoadMore}
                      disabled={loadingMore || state !== 'ready'}
                    >
                      {loadingMore
                        ? t('Chargement…')
                        : loadMoreError
                          ? t('Réessayer')
                          : t('Afficher plus de résultats')}
                    </Button>
                  )}
                </>
              )}
            </>
          ) : (
            <EmptyState
              role="status"
              headingAs="h2"
              icon={<Search size={30} />}
              title={
                searching
                  ? t('Aucun titre trouvé.')
                  : t('Quel film ou quelle série\u00A0?')
              }
              description={
                searching
                  ? t('Essayez un autre titre ou quelques mots plus courts.')
                  : t('Saisissez un titre pour parcourir votre bibliothèque.')
              }
            />
          )}
        </motion.div>
      )}
      {showDiscovery && (
        <div
          className={view === 'discovery' ? 'search-discovery-only' : undefined}
        >
          {discovery}
        </div>
      )}
    </section>
  )
}
