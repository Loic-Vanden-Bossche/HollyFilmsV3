import { useI18n } from '../i18n/I18nProvider.tsx'
import { motion } from 'motion/react'
import { usePerformanceReducedMotion as useReducedMotion } from '../performance/PerformanceProvider.tsx'
import { duration, distance, ease } from '../motion/tokens.ts'
import { Search, RotateCcw } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { AlertBanner } from './AlertBanner.tsx'
import { Button } from './Button.tsx'
import { EmptyState } from './EmptyState.tsx'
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
  ...tileProps
}: Omit<ComponentProps<typeof VirtualMediaGrid>, 'items' | 'total'> & {
  query: string
  results: SearchPageData
  paused: boolean
  discovery?: ReactNode
}) {
  const { t } = useI18n()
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
          <h2>
            {searching ? t('Résultats') : t('Les ajouts récents')}
            {state === 'ready' && searching && <span>{total}</span>}
          </h2>
        </div>
        <p className="home-sort" role="status" aria-live="polite">
          {state === 'loading'
            ? t('Recherche en cours…')
            : state === 'error'
              ? ''
              : searching
                ? t(total === 1 ? '{count} titre' : '{count} titres', {
                    count: total,
                  })
                : t('Un titre vous tente ?')}
        </p>
      </motion.div>
      <motion.div
        key={state === 'loading' && items.length ? 'ready' : state}
        initial={reduced ? false : { opacity: 0.7 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0 : duration.micro }}
      >
        {state === 'loading' && !items.length ? (
          <div className="home-grid" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} variant="poster" />
            ))}
          </div>
        ) : state === 'error' ? (
          <EmptyState
            role="alert"
            headingAs="h3"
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
        ) : items.length ? (
          <>
            <VirtualMediaGrid {...tileProps} items={items} total={total} />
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
                title={t('La suite des résultats n’a pas pu être chargée.')}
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
        ) : (
          <EmptyState
            role="status"
            headingAs="h2"
            icon={<Search size={30} />}
            title={
              searching
                ? t('Aucun titre trouvé.')
                : t('Quel film ou quelle série ?')
            }
            description={
              searching
                ? t('Essayez un autre titre ou quelques mots plus courts.')
                : t('Saisissez un titre pour parcourir votre bibliothèque.')
            }
          />
        )}
      </motion.div>
      {discovery}
    </section>
  )
}
