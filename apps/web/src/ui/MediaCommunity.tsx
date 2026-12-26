import { localizeError } from '../i18n/api-messages.ts'
import { formatNumber, localizeText, type Message } from '../i18n/messages.ts'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { Button } from './Button.tsx'
import { Tooltip } from './Tooltip.tsx'
import { Select } from './Select.tsx'
import {
  useId,
  useRef,
  useState,
  type FormEventHandler,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import { duration, ease, distance } from '../motion/tokens.ts'
import './community-motion.css'
import {
  ChevronDown,
  ExternalLink,
  MessageSquarePlus,
  Search,
  Settings2,
  Star,
  Trash2,
} from 'lucide-react'
import type {
  ReviewPage,
  WatchProviders,
  MediaReview,
} from '@hollyfilms/shared/media-details'
import { safeExternalUrl } from '@hollyfilms/shared/media-details'
import { MediaRail } from './MediaRail.tsx'

export type MediaProvidersProps = {
  providers?: WatchProviders
  providerLoading?: boolean
  providerError?: boolean
  onRetryProviders?: () => void
  region: string
  onRegion: (region: string) => void
}

export type MediaReviewsProps = {
  reviews?: ReviewPage
  reviewsLoading?: boolean
  reviewsError?: boolean
  onRetryReviews?: () => void
  page: number
  onPage: (page: number) => void
  onSave?: (content: string, rating: number | null) => Promise<void>
  onDelete?: () => Promise<void>
  initialEditing?: boolean
}

export type MediaCommunityProps = MediaProvidersProps & MediaReviewsProps

const watchOfferKeys: Record<string, Message> = {
  flatrate: 'Abonnement',
  Abonnement: 'Abonnement',
  free: 'Gratuit',
  Gratuit: 'Gratuit',
  ads: 'Avec publicité',
  'Avec publicité': 'Avec publicité',
  rent: 'Location',
  Location: 'Location',
  buy: 'Achat',
  Achat: 'Achat',
}

export function MediaProviders({
  providers,
  providerLoading,
  providerError,
  onRetryProviders,
  region,
  onRegion,
}: MediaProvidersProps) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const present = useIsPresent()
  const [settings, setSettings] = useState(false),
    [searching, setSearching] = useState(false),
    [search, setSearch] = useState('')
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const regionName = countries.of(region) ?? region
  return (
    <section
      id="detail-providers"
      className="detail-provider-panel"
      aria-labelledby="detail-provider-title"
    >
      <div className="detail-section-heading">
        <div>
          <p className="home-eyebrow">{t('Ailleurs aussi')}</p>
          <h3 id="detail-provider-title">
            {t('Disponible en {region}', { region: regionName })}
          </h3>
        </div>
        <div className="detail-rail-controls">
          <Tooltip>
            <button
              className="glass-control"
              aria-label={t('Rechercher une plateforme')}
              aria-expanded={searching}
              onClick={() => setSearching(!searching)}
            >
              <Search size={18} />
            </button>
          </Tooltip>
          <Tooltip>
            <button
              className="glass-control"
              aria-label={t('Paramètres des disponibilités')}
              aria-expanded={settings}
              onClick={() => setSettings(!settings)}
            >
              <Settings2 size={18} />
            </button>
          </Tooltip>
        </div>
      </div>
      {settings && (
        <label className="detail-field">
          {t('Pays des disponibilités')}
          <Select
            aria-label={t('Pays des disponibilités')}
            value={region}
            onValueChange={(value) => onRegion(value)}
          >
            {[
              ...new Set([
                'FR',
                'CH',
                'BE',
                'CA',
                'US',
                'GB',
                ...(providers?.regions ?? []),
              ]),
            ]
              .sort((a, b) =>
                (countries.of(a) ?? a).localeCompare(
                  countries.of(b) ?? b,
                  locale,
                ),
              )
              .map((code) => (
                <option key={code} value={code}>
                  {countries.of(code) ?? code}
                </option>
              ))}
          </Select>
        </label>
      )}
      {searching && (
        <label className="detail-field">
          {t('Rechercher une plateforme')}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Netflix, Prime Video…')}
          />
        </label>
      )}
      {providerLoading ? (
        <p className="detail-status" role="status">
          {t('Recherche des disponibilités…')}
        </p>
      ) : providerError ? (
        <p className="detail-status" role="alert">
          {t('Impossible de charger les plateformes.')}{' '}
          <button onClick={onRetryProviders}>{t('Réessayer')}</button>
        </p>
      ) : providers?.status === 'unconfigured' ? (
        <p className="detail-status">
          {t(
            'Les disponibilités seront accessibles après l’activation de TMDB par l’administrateur.',
          )}
        </p>
      ) : providers?.status === 'unmatched' ? (
        <p className="detail-status">
          {t('Aucune correspondance TMDB n’est renseignée pour ce titre.')}
        </p>
      ) : (
        <>
          <div className="detail-providers">
            {providers?.providers
              .filter(
                (p) =>
                  !searching ||
                  p.name
                    .toLocaleLowerCase()
                    .includes(search.toLocaleLowerCase()),
              )
              .map((p) => (
                <motion.a
                  key={p.id}
                  className="detail-provider"
                  layout={reduced || !present ? false : 'position'}
                  layoutDependency={searching ? search : region}
                  transition={{ duration: duration.micro, ease: ease.out }}
                  href={safeExternalUrl(providers.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {p.logo ? (
                    <img src={p.logo} alt="" loading="lazy" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="detail-provider-placeholder"
                    >
                      {p.name.slice(0, 1)}
                    </span>
                  )}
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.offers
                        .map((offer) =>
                          Object.hasOwn(watchOfferKeys, offer)
                            ? t(watchOfferKeys[offer])
                            : localizeText(t, offer),
                        )
                        .join(' · ')}
                    </small>
                  </span>
                  <ExternalLink size={13} />
                </motion.a>
              ))}
          </div>
          {!providers?.providers.length && (
            <p className="detail-status">
              {t('Aucune offre renseignée dans ce pays.')}
            </p>
          )}
          {searching &&
            !!providers?.providers.length &&
            !providers.providers.some((p) =>
              p.name.toLowerCase().includes(search.toLowerCase()),
            ) && (
              <p className="detail-status">
                {t('Aucune plateforme ne correspond à cette recherche.')}
              </p>
            )}
        </>
      )}
      <p className="detail-providers-attribution">
        {t('Disponibilités\u00A0:')}{' '}
        <a
          href="https://www.justwatch.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          JustWatch
        </a>{' '}
        {t('via')}{' '}
        <a
          href="https://www.themoviedb.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          TMDB
        </a>
        {t('. Les liens ouvrent les offres du titre, selon le pays.')}
      </p>
    </section>
  )
}

export function MediaReviews({
  reviews,
  reviewsLoading,
  reviewsError,
  onRetryReviews,
  page,
  onPage,
  onSave,
  onDelete,
  initialEditing = false,
}: MediaReviewsProps) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const writeButton = useRef<HTMLButtonElement>(null)
  const ratingLabelId = useId()
  const [collapsed, setCollapsed] = useState(false),
    [editing, setEditing] = useState(initialEditing),
    [content, setContent] = useState(() =>
      initialEditing ? (reviews?.own?.content ?? '') : '',
    ),
    [rating, setRating] = useState(() =>
      initialEditing ? (reviews?.own?.rating?.toString() ?? '') : '',
    )
  const [saving, setSaving] = useState(false),
    [error, setError] = useState<Error>(),
    [saved, setSaved] = useState(''),
    [confirmDelete, setConfirmDelete] = useState(false)
  const numericRating = rating === '' ? null : Number(rating)
  const ratingText =
    numericRating != null
      ? t('{rating} sur 10', { rating: numericRating.toLocaleString(locale) })
      : t('Sans note')
  const stepHalfLabel = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(-0.5)
  const onRatingKeyDown = (event: KeyboardEvent) => {
    if (saving) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = Math.min(10, (numericRating ?? 0) + 0.5)
      setRating(String(next))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      const next = (numericRating ?? 0.5) - 0.5
      setRating(next <= 0 ? '' : String(next))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setRating('')
    } else if (event.key === 'End') {
      event.preventDefault()
      setRating('10')
    }
  }
  const openEditor = () => {
    setContent(reviews?.own?.content ?? '')
    setRating(reviews?.own?.rating?.toString() ?? '')
    setEditing(true)
    setSaved('')
    setError(undefined)
  }
  function closeEditor() {
    setEditing(false)
    setConfirmDelete(false)
    writeButton.current?.focus({ preventScroll: true })
  }
  async function save(remove = false) {
    setSaving(true)
    setError(undefined)
    try {
      if (remove) await onDelete?.()
      else await onSave?.(content, rating === '' ? null : Number(rating))
      closeEditor()
      setSaved(
        remove ? 'Votre avis a été supprimé.' : 'Votre avis a été enregistré.',
      )
    } catch (e) {
      setError(e instanceof Error ? e : new Error())
    } finally {
      setSaving(false)
    }
  }
  return (
    <section
      id="detail-reviews"
      className="detail-reviews"
      aria-labelledby="detail-reviews-title"
    >
      <div className="detail-section-heading">
        <h3 id="detail-reviews-title">
          {t('Avis')}{' '}
          <span>
            {reviews?.total != null ? formatNumber(locale, reviews.total) : '—'}
          </span>
        </h3>
        <Tooltip>
          <button
            className="glass-control"
            aria-label={
              collapsed ? t('Afficher les avis') : t('Replier les avis')
            }
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <ChevronDown
              size={18}
              style={{
                transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)',
              }}
            />
          </button>
        </Tooltip>
      </div>
      {!collapsed && (
        <>
          {onSave && (
            <button
              ref={writeButton}
              className="detail-write glass-control"
              onClick={openEditor}
            >
              <MessageSquarePlus size={17} />
              {reviews?.own ? t('Modifier mon avis') : t('Écrire un avis')}
            </button>
          )}
          <AnimatePresence initial={false}>
            {editing && (
              <ReviewEditor
                reduced={reduced}
                onSubmit={(e) => {
                  e.preventDefault()
                  void save()
                }}
              >
                <div className="detail-field">
                  <span id={ratingLabelId}>{t('Votre note sur 10')}</span>
                  <div className="detail-rating-controls">
                    <div
                      role="group"
                      aria-labelledby={ratingLabelId}
                      className="rating-stars"
                      onKeyDown={onRatingKeyDown}
                    >
                      {Array.from({ length: 10 }, (_, index) => {
                        const value = index + 1
                        const filled =
                          numericRating != null && numericRating >= value
                        const half =
                          numericRating != null &&
                          numericRating >= value - 0.5 &&
                          numericRating < value
                        const pressed = numericRating === value
                        return (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={pressed}
                            aria-label={t('{rating} sur 10', { rating: value })}
                            className="rating-star-button"
                            data-filled={filled || undefined}
                            data-half={half || undefined}
                            disabled={saving}
                            onClick={() => setRating(String(value))}
                          >
                            <Star
                              size={18}
                              fill={filled ? 'currentColor' : 'none'}
                              aria-hidden="true"
                            />
                            <span className="rating-star-num">{value}</span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="detail-rating-actions">
                      <span
                        className="detail-rating-value"
                        role="slider"
                        tabIndex={saving ? -1 : 0}
                        aria-labelledby={ratingLabelId}
                        aria-valuemin={0}
                        aria-valuemax={10}
                        aria-valuenow={numericRating ?? 0}
                        aria-valuetext={ratingText}
                        aria-live="polite"
                        onKeyDown={onRatingKeyDown}
                      >
                        {ratingText}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={
                          saving ||
                          numericRating == null ||
                          numericRating <= 0.5
                        }
                        aria-label={t('Retirer un demi-point')}
                        onClick={() => {
                          if (numericRating == null) return
                          const next = Math.max(0.5, numericRating - 0.5)
                          setRating(String(next))
                        }}
                      >
                        {stepHalfLabel}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={saving || rating === ''}
                        onClick={() => setRating('')}
                      >
                        {t('Sans note')}
                      </Button>
                    </div>
                  </div>
                </div>
                <label className="detail-field">
                  {t('Votre avis')}
                  <textarea
                    rows={5}
                    maxLength={10000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    disabled={saving}
                    placeholder={t('Votre avis sur ce titre…')}
                  />
                </label>
                <p className="detail-status">
                  {t(
                    '{count} / {max} caractères · Visible par les membres ayant accès à ce titre.',
                    { count: content.length, max: 10000 },
                  )}
                </p>
                <div className="detail-editor-actions">
                  <button
                    type="submit"
                    className="home-primary"
                    disabled={saving || (!content.trim() && rating === '')}
                  >
                    {saving ? t('Enregistrement…') : t('Enregistrer')}
                  </button>
                  <button
                    type="button"
                    className="glass-control"
                    disabled={saving}
                    onClick={closeEditor}
                  >
                    {t('Annuler')}
                  </button>
                  {reviews?.own && onDelete && (
                    <button
                      type="button"
                      className="glass-control"
                      disabled={saving}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={15} />
                      {t('Supprimer mon avis')}
                    </button>
                  )}
                </div>
                {confirmDelete && (
                  <div className="detail-delete-confirm">
                    <p>{t('Supprimer définitivement votre avis\u00A0?')}</p>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void save(true)}
                    >
                      {t('Oui, supprimer')}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmDelete(false)}
                    >
                      {t('Conserver')}
                    </button>
                  </div>
                )}
              </ReviewEditor>
            )}
          </AnimatePresence>
          {error && (
            <p role="alert" className="detail-error">
              {localizeError(
                t,
                error,
                'Impossible d’enregistrer votre avis. Réessayez.',
              )}
            </p>
          )}
          {saved && (
            <p role="status" className="detail-success">
              {localizeText(t, saved)}
            </p>
          )}
          {reviewsLoading ? (
            <p className="detail-status" role="status">
              {t('Chargement des avis…')}
            </p>
          ) : reviewsError ? (
            <p role="alert" className="detail-status">
              {t('Impossible de charger les avis.')}{' '}
              <button onClick={onRetryReviews}>{t('Réessayer')}</button>
            </p>
          ) : (
            <>
              {!!reviews?.items.length && (
                <MediaRail title={t('Les avis')} kind="review">
                  {reviews.items.map((review) => (
                    <ReviewCard key={review.id} review={review} />
                  ))}
                </MediaRail>
              )}
              {!reviews?.items.length && (
                <p className="detail-status">
                  {t('Aucun avis pour le moment.')}
                </p>
              )}
              {reviews?.external === 'unavailable' && (
                <p role="status" className="detail-status">
                  {t('Les critiques TMDB sont momentanément indisponibles.')}{' '}
                  <button onClick={onRetryReviews}>{t('Réessayer')}</button>
                </p>
              )}
              {reviews?.external === 'unconfigured' && (
                <p className="detail-status">
                  {t(
                    'Les avis des membres sont disponibles. L’ajout des critiques TMDB nécessite l’activation du service par l’administrateur.',
                  )}
                </p>
              )}
              {(page > 1 || reviews?.hasMore) && (
                <div className="detail-review-pagination">
                  <button
                    className="glass-control"
                    disabled={page === 1}
                    onClick={() => onPage(page - 1)}
                  >
                    {t('Précédent')}
                  </button>
                  <span>{t('Page {page}', { page })}</span>
                  <button
                    className="glass-control"
                    disabled={!reviews?.hasMore}
                    onClick={() => onPage(page + 1)}
                  >
                    {t('Suivant')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

export function MediaCommunity({
  providers,
  providerLoading,
  providerError,
  onRetryProviders,
  reviews,
  reviewsLoading,
  reviewsError,
  onRetryReviews,
  region,
  onRegion,
  page,
  onPage,
  onSave,
  onDelete,
}: MediaCommunityProps) {
  return (
    <>
      <MediaProviders
        providers={providers}
        providerLoading={providerLoading}
        providerError={providerError}
        onRetryProviders={onRetryProviders}
        region={region}
        onRegion={onRegion}
      />
      <MediaReviews
        reviews={reviews}
        reviewsLoading={reviewsLoading}
        reviewsError={reviewsError}
        onRetryReviews={onRetryReviews}
        page={page}
        onPage={onPage}
        onSave={onSave}
        onDelete={onDelete}
      />
    </>
  )
}
function ReviewEditor({
  children,
  onSubmit,
  reduced,
}: {
  children: ReactNode
  onSubmit: FormEventHandler<HTMLFormElement>
  reduced: boolean
}) {
  const present = useIsPresent()
  return (
    <motion.form
      className="detail-review-editor"
      inert={!present}
      initial={{ opacity: 0.6, y: reduced ? 0 : distance.panel }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduced ? 0 : -distance.control }}
      transition={{
        duration: reduced ? 0 : duration.micro,
        ease: ease.out,
      }}
      onSubmit={onSubmit}
    >
      {children}
    </motion.form>
  )
}
function ReviewCard({ review }: { review: MediaReview }) {
  const { t, locale } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const date = new Date(review.date)
  return (
    <article className="detail-review-card">
      <header>
        <strong>
          {review.author}
          {review.own && <small>{t('Votre avis')}</small>}
        </strong>
        {review.rating != null && (
          <span className="detail-review-rating">
            <Star size={17} fill="currentColor" />
            {review.rating.toLocaleString(locale)}
            <small>/10</small>
          </span>
        )}
      </header>
      <p className="detail-review-source">
        {!Number.isNaN(date.getTime()) &&
          date.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}{' '}
        ·{' '}
        {safeExternalUrl(review.url) ? (
          <a href={review.url} target="_blank" rel="noopener noreferrer">
            {review.source}
            <ExternalLink size={12} />
          </a>
        ) : (
          review.source
        )}
      </p>
      <p className="detail-review-content">
        {review.content.slice(0, 440)}
        {expanded && (
          <span className="review-continuation">
            {review.content.slice(440)}
          </span>
        )}
        {!expanded && review.content.length > 440 ? '…' : ''}
      </p>
      {review.content.length > 440 && (
        <button
          className="detail-text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t('Réduire') : t('Lire la suite')}
        </button>
      )}
    </article>
  )
}
