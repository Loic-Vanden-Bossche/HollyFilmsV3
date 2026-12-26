import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Check,
  Film,
  LoaderCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import type {
  DiscoverySeason,
  DiscoveryTitle,
  MediaRequestItem,
} from '@hollyfilms/shared/requests'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { pluralCategory } from '../i18n/messages.ts'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import { getTvRequestSeasons, requestLanguage } from '../requests-api.ts'
import { useModalPresence } from './use-modal-presence.ts'
import { duration, ease, spring } from '../motion/tokens.ts'
import { AlertBanner } from './AlertBanner.tsx'
import { AppLink } from './AppLink.tsx'
import { Button } from './Button.tsx'
import '../requests.css'

const fallbackFocus = (opener: HTMLElement) =>
  opener
    .closest('.discovery-results')
    ?.querySelector<HTMLElement>('.request-link') ?? null

export function MediaRequestDialog({
  title,
  session,
  administrator = false,
  pending = false,
  request,
  error,
  offerRequests = false,
  onConfirm,
  onClose,
}: {
  title: DiscoveryTitle
  session?: JellyfinSession
  administrator?: boolean
  pending?: boolean
  request?: MediaRequestItem
  error?: string
  offerRequests?: boolean
  onConfirm: (seasons?: number[]) => void
  onClose: () => void
}) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const id = useId()
  const { dialog, surface, present } = useModalPresence(fallbackFocus)
  const outside = useRef(false)
  const busy = pending && !request
  const directSeasons =
    title.type === 'tv'
      ? (title.seasons?.filter((season) => season.seasonNumber >= 1) ?? [])
      : []
  const [tvMeta, setTvMeta] = useState<{
    id: number
    seasons: DiscoverySeason[]
  }>()
  const [excludedSeasons, setExcludedSeasons] = useState<Set<number>>(
    () => new Set(),
  )
  useEffect(() => {
    if (!session || title.type !== 'tv' || directSeasons.length > 0 || request)
      return
    const controller = new AbortController()
    void getTvRequestSeasons(
      session,
      title.id,
      requestLanguage(locale),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setTvMeta({
            id: title.id,
            seasons: data.seasons.filter((season) => season.seasonNumber >= 1),
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTvMeta({ id: title.id, seasons: [] })
        }
      })
    return () => controller.abort()
  }, [session, title.id, title.type, directSeasons.length, request, locale])
  const loadingSeasons = Boolean(
    session &&
    title.type === 'tv' &&
    !directSeasons.length &&
    !request &&
    tvMeta?.id !== title.id,
  )
  const fetchedSeasons = tvMeta?.id === title.id ? tvMeta.seasons : undefined
  const fallbackSeasons: DiscoverySeason[] =
    title.type === 'tv' &&
    !directSeasons.length &&
    !fetchedSeasons?.length &&
    title.numberOfSeasons &&
    title.numberOfSeasons > 0
      ? Array.from({ length: title.numberOfSeasons }, (_, index) => ({
          seasonNumber: index + 1,
        }))
      : []
  const seasons = directSeasons.length
    ? directSeasons
    : fetchedSeasons?.length
      ? fetchedSeasons
      : fallbackSeasons
  const selectedSeasons = seasons
    .filter((season) => !excludedSeasons.has(season.seasonNumber))
    .map((season) => season.seasonNumber)
  const allSelected =
    seasons.length > 0 && selectedSeasons.length === seasons.length
  return (
    <motion.dialog
      ref={dialog}
      className="media-request-dialog"
      inert={!present}
      data-exiting={!present || undefined}
      aria-labelledby={id + '-heading'}
      aria-describedby={id + '-description'}
      aria-busy={busy}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : duration.micro }}
      onCancel={(event) => {
        if (event.defaultPrevented) return
        event.preventDefault()
        if (!busy) onClose()
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (!busy) onClose()
        }
      }}
      onPointerDownCapture={(event) => {
        outside.current = event.target === event.currentTarget
      }}
      onPointerCancel={() => {
        outside.current = false
      }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget && !busy)
          onClose()
        outside.current = false
      }}
    >
      <motion.section
        ref={surface}
        className="media-request-surface"
        initial={{ opacity: 0, y: reduced ? 0 : 12, scale: reduced ? 1 : 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: reduced ? 0 : 6, scale: reduced ? 1 : 0.98 }}
        transition={{
          duration: reduced ? 0 : duration.panel,
          ease: ease.out,
        }}
      >
        <Button
          variant="ghost"
          size="icon"
          className="media-request-close"
          aria-label={t('Fermer')}
          onClick={onClose}
          disabled={busy}
        >
          <X size={18} aria-hidden="true" />
        </Button>
        <motion.div
          className="media-request-film"
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0 : duration.panel,
            delay: reduced ? 0 : duration.stagger,
            ease: ease.out,
          }}
        >
          <div className="media-request-poster">
            <Film aria-hidden="true" />
            {title.poster && (
              <img
                src={title.poster}
                alt=""
                decoding="async"
                onError={(event) => {
                  event.currentTarget.style.display = 'none'
                }}
              />
            )}
          </div>
          <div>
            <p className="home-section-kicker">{t('DEMANDE DE MÉDIA')}</p>
            <h2>{title.title}</h2>
            <p>
              {t(title.type === 'movie' ? 'Film' : 'Série')}
              {title.year ? ` · ${title.year}` : ''}
            </p>
          </div>
        </motion.div>
        <motion.div
          key={request ? 'success' : 'confirm'}
          className="media-request-content"
          initial={{ opacity: 0, y: reduced ? 0 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0 : duration.micro,
            ease: ease.out,
          }}
        >
          {request ? (
            <>
              <div className="media-request-receipt" role="status">
                <motion.span
                  className="media-request-seal"
                  aria-hidden="true"
                  initial={reduced ? false : { scale: 0.7, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={spring.control}
                >
                  <Check size={26} />
                </motion.span>
                <h3 id={id + '-heading'}>{t('Demande enregistrée')}</h3>
                <p id={id + '-description'}>
                  {request.status === 1
                    ? t('Demande envoyée. Elle attend une approbation.')
                    : [2, 5].includes(request.status)
                      ? t('Demande approuvée automatiquement.')
                      : t(
                          'Demande déjà enregistrée. Consultez son statut dans Mes demandes.',
                        )}
                </p>
              </div>
              {offerRequests && (
                <p className="media-request-follow-up">
                  {t(
                    'Retrouvez son avancement dans Mes demandes. Souhaitez-vous y aller\u00A0?',
                  )}
                </p>
              )}
              <div className="media-request-actions">
                {offerRequests && (
                  <Button asChild variant="primary">
                    <AppLink autoFocus href="/requests">
                      {t('Voir mes demandes')}
                      <ArrowRight size={17} aria-hidden="true" />
                    </AppLink>
                  </Button>
                )}
                <Button
                  autoFocus={!offerRequests}
                  variant="secondary"
                  onClick={onClose}
                >
                  {t('Continuer à explorer')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <h3 id={id + '-heading'}>
                {t(
                  title.type === 'tv'
                    ? seasons.length > 0
                      ? 'Choisissez les saisons à demander.'
                      : 'Demander toutes les saisons disponibles\u00A0?'
                    : 'Ajouter ce film aux demandes\u00A0?',
                )}
              </h3>
              <p id={id + '-description'} className="media-request-policy">
                <ShieldCheck size={18} aria-hidden="true" />
                {administrator
                  ? t(
                      'Les demandes administrateur sont approuvées automatiquement.',
                    )
                  : t('Une approbation administrateur sera nécessaire.')}
              </p>
              {title.type === 'tv' && loadingSeasons && (
                <p role="status" className="mt-3 text-xs text-muted-foreground">
                  {t('Chargement des saisons…')}
                </p>
              )}
              {title.type === 'tv' && seasons.length > 0 && (
                <fieldset className="media-request-seasons" disabled={busy}>
                  <div className="media-request-seasons-header">
                    <legend>{t('Saisons')}</legend>
                    {seasons.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setExcludedSeasons(
                            allSelected
                              ? new Set(
                                  seasons.map((season) => season.seasonNumber),
                                )
                              : new Set(),
                          )
                        }
                      >
                        {allSelected
                          ? t('Tout désélectionner')
                          : t('Tout sélectionner')}
                      </Button>
                    )}
                  </div>
                  <div className="media-request-seasons-grid">
                    {seasons.map((season) => {
                      const label = t('Saison {number}', {
                        number: season.seasonNumber,
                      })
                      const checked = !excludedSeasons.has(season.seasonNumber)
                      return (
                        <label
                          key={season.seasonNumber}
                          className="media-request-season"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={label}
                            onChange={(event) => {
                              setExcludedSeasons((previous) => {
                                const next = new Set(previous)
                                if (event.target.checked)
                                  next.delete(season.seasonNumber)
                                else next.add(season.seasonNumber)
                                return next
                              })
                            }}
                          />
                          <span>{label}</span>
                          {season.episodeCount != null && (
                            <small>
                              {t(
                                pluralCategory(locale, season.episodeCount) ===
                                  'one'
                                  ? '{count} épisode'
                                  : '{count} épisodes',
                                { count: season.episodeCount },
                              )}
                            </small>
                          )}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              )}
              <AnimatePresence initial={false}>
                {error && (
                  <motion.div
                    key="error"
                    initial={{ opacity: 0, y: reduced ? 0 : -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mt-3"
                  >
                    <AlertBanner tone="error" title={error} />
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="media-request-actions">
                <Button
                  variant="primary"
                  disabled={
                    busy ||
                    loadingSeasons ||
                    (seasons.length > 0 && selectedSeasons.length === 0)
                  }
                  onClick={() =>
                    seasons.length > 0
                      ? onConfirm(selectedSeasons)
                      : onConfirm()
                  }
                >
                  <motion.span
                    aria-hidden="true"
                    animate={{ rotate: busy && !reduced ? 360 : 0 }}
                    transition={
                      busy && !reduced
                        ? { duration: 1.2, repeat: Infinity, ease: 'linear' }
                        : { duration: reduced ? 0 : duration.micro }
                    }
                  >
                    {busy ? <LoaderCircle size={17} /> : <Send size={17} />}
                  </motion.span>
                  {busy ? t('Envoi…') : t('Confirmer')}
                </Button>
                <Button
                  autoFocus
                  variant="secondary"
                  disabled={busy}
                  onClick={onClose}
                >
                  {t('Annuler')}
                </Button>
              </div>
            </>
          )}
        </motion.div>
      </motion.section>
    </motion.dialog>
  )
}
