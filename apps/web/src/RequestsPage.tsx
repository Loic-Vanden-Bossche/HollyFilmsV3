import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Check, X, RotateCcw, Download, Clock3, Play } from 'lucide-react'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import type {
  MediaRequestItem,
  RequestFilter,
} from '@hollyfilms/shared/requests'
import {
  cancelMediaRequest,
  getMediaRequests,
  getRequestOptions,
  decideMediaRequest,
  requestLanguage,
} from './requests-api.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import { localizeError } from './i18n/api-messages.ts'
import { formatNumber, formatPercent } from './i18n/messages.ts'
import { usePerformanceReducedMotion } from './performance/PerformanceProvider.tsx'
import { duration, ease, spring } from './motion/tokens.ts'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { AppLink } from './ui/AppLink.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { MemberPageShell } from './ui/MemberPageShell.tsx'
import type { MemberShellAccount } from './ui/member-shell-account.ts'
import { RequestRow } from './ui/RequestRow.tsx'
import { Select } from './ui/Select.tsx'
import { Skeleton } from './ui/Skeleton.tsx'
import { navigateTo, useAppLocation } from './use-app-route.ts'
import './requests.css'
import { SubtitleRequests } from './SubtitleRequests.tsx'

const filters = {
  all: 'Toutes',
  pending: 'En attente',
  approved: 'Approuvées',
  processing: 'En traitement',
  available: 'Disponibles',
  failed: 'En échec',
} as const
const statuses = {
  1: 'En attente',
  2: 'Approuvée',
  3: 'Refusée',
  4: 'Échec',
  5: 'Disponible',
} as const
const downloadStatuses = {
  downloading: 'Téléchargement en cours',
  paused: 'En pause',
  queued: 'En file d’attente',
  pending: 'À télécharger',
  importpending: 'Importation',
  completed: 'Téléchargement terminé',
  failed: 'Échec',
  warning: 'Attention requise',
} as const
function status(item: MediaRequestItem) {
  if (item.status === 3 || item.status === 4) return statuses[item.status]
  if (item.downloads.length) return 'Téléchargement en cours'
  if (item.title.mediaStatus === 5) return 'Disponible'
  if (item.title.mediaStatus === 4) return 'Partiellement disponible'
  return statuses[item.status as keyof typeof statuses] ?? 'État inconnu'
}
export function RequestsPage({
  session,
  administrator = false,
  embedded = false,
  account,
}: {
  session: JellyfinSession
  administrator?: boolean
  embedded?: boolean
  account?: MemberShellAccount
}) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const indicator = useId()
  const cache = useQueryClient()
  const loc = useAppLocation()
  const section =
    !embedded && new URLSearchParams(loc.search).get('section') === 'subtitles'
      ? 'subtitles'
      : 'media'
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState<RequestFilter>('all')
  const [rejecting, setRejecting] = useState<number>()
  const data = useQuery({
    queryKey: ['media-requests', session, administrator, page, filter, locale],
    queryFn: ({ signal }) =>
      getMediaRequests(
        session,
        administrator,
        page,
        filter,
        requestLanguage(locale),
        signal,
      ),
    retry: false,
    enabled: section === 'media',
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
  })
  const options = useQuery({
    queryKey: ['request-options', session],
    queryFn: ({ signal }) => getRequestOptions(session, signal),
    staleTime: 30000,
    retry: false,
    enabled: section === 'media',
  })
  const decision = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: number
      action: 'approve' | 'decline' | 'retry'
    }) => decideMediaRequest(session, id, action),
    onSuccess: () => setRejecting(undefined),
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ['media-requests'] }),
        cache.invalidateQueries({ queryKey: ['request-search'] }),
        cache.invalidateQueries({ queryKey: ['request-options'] }),
      ]),
  })
  const cancel = useMutation({
    mutationFn: (id: number) => cancelMediaRequest(session, id),
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ['media-requests'] }),
        cache.invalidateQueries({ queryKey: ['request-search'] }),
        cache.invalidateQueries({ queryKey: ['request-options'] }),
      ]),
  })
  const date = (value: string) => {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime())
      ? '—'
      : new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(parsed)
  }
  const tabs = (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <nav className="subtitle-tabs mb-0" aria-label={t('Type de demande')}>
        {(['media', 'subtitles'] as const).map((value) => (
          <button
            key={value}
            className="glass-control"
            aria-pressed={section === value}
            onClick={() => {
              const url = new URL(window.location.href)
              url.searchParams.set('section', value)
              void navigateTo(url.pathname + url.search + url.hash, 'replace')
            }}
          >
            {section === value && (
              <motion.span
                className="selection-light"
                aria-hidden="true"
                layoutId={reduced ? undefined : indicator}
                transition={spring.control}
              />
            )}
            {t(value === 'media' ? 'Médias' : 'Sous-titres')}
          </button>
        ))}
      </nav>
      {!administrator && options.data?.seerrUrl && (
        <Button asChild variant="secondary" size="sm">
          <AppLink href="/admin?section=media">
            {t('Gérer les demandes')}
          </AppLink>
        </Button>
      )}
    </div>
  )
  const Heading = embedded ? 'h2' : 'h1'
  const SubHeading = embedded ? 'h3' : 'h2'
  const content = (
    <div
      className={embedded ? 'requests-page requests-embedded' : 'requests-page'}
    >
      {!embedded && tabs}
      {section === 'subtitles' ? (
        <SubtitleRequests
          session={session}
          administrator={administrator}
          embedded={embedded}
        />
      ) : (
        <>
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: duration.scene, ease: ease.out }}
          >
            {!embedded && (
              <p className="home-section-kicker">
                {administrator
                  ? t('GESTION DU CATALOGUE')
                  : t('VOTRE SÉLECTION À VENIR')}
              </p>
            )}
            <Heading>
              {administrator ? t('Demandes de médias') : t('Mes demandes')}
            </Heading>
            <p className="requests-intro">
              {administrator
                ? t('Approuvez les demandes et suivez leur acquisition.')
                : t(
                    'Suivez vos demandes, de l’approbation à la disponibilité.',
                  )}
            </p>
          </motion.div>
          {administrator && options.data && (
            <section
              className="request-admin-summary"
              aria-label={t('Services et statistiques')}
            >
              {Object.entries(options.data.counts ?? {})
                .filter(([key]) =>
                  [
                    'total',
                    'pending',
                    'approved',
                    'processing',
                    'available',
                    'declined',
                    'failed',
                  ].includes(key),
                )
                .map(([key, value]) => (
                  <div className="glass-panel" key={key}>
                    <span>
                      {t(
                        key === 'total'
                          ? 'Toutes'
                          : key === 'declined'
                            ? 'Refusées'
                            : filters[key as keyof typeof filters],
                      )}
                    </span>
                    <strong>{formatNumber(locale, value)}</strong>
                  </div>
                ))}
              <div className="glass-panel">
                <span>Radarr</span>
                <strong>
                  {options.data.services
                    ?.filter((service) => service.type === 'movie')
                    .map((service) => service.name)
                    .join(', ') || t('Non configuré')}
                </strong>
              </div>
              <div className="glass-panel">
                <span>Sonarr</span>
                <strong>
                  {options.data.services
                    ?.filter((service) => service.type === 'tv')
                    .map((service) => service.name)
                    .join(', ') || t('Non configuré')}
                </strong>
              </div>
              {options.data.seerrUrl && (
                <Button asChild variant="link" size="sm">
                  <a
                    href={options.data.seerrUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('Ouvrir Seerr')}
                  </a>
                </Button>
              )}
            </section>
          )}
          <div className="requests-toolbar">
            <label>
              {t('État des demandes')}
              <Select
                aria-label={t('État des demandes')}
                value={filter}
                onValueChange={(value) => {
                  if (Object.hasOwn(filters, value)) {
                    setFilter(value as RequestFilter)
                    setPage(1)
                  }
                }}
              >
                {Object.entries(filters).map(([key, label]) => (
                  <option key={key} value={key}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void data.refetch()
                void options.refetch()
              }}
              disabled={data.isFetching}
            >
              <RotateCcw size={16} aria-hidden="true" />
              {t('Actualiser')}
            </Button>
          </div>
          {options.isError && (
            <AlertBanner
              tone="error"
              className="my-3"
              title={localizeError(
                t,
                options.error,
                'Impossible de charger les services.',
              )}
            />
          )}
          {decision.isError && (
            <AlertBanner
              tone="error"
              className="my-3"
              title={localizeError(
                t,
                decision.error,
                'Impossible de traiter cette demande.',
              )}
            />
          )}
          {cancel.isError && (
            <AlertBanner
              tone="error"
              className="my-3"
              title={localizeError(
                t,
                cancel.error,
                'Impossible d’annuler cette demande.',
              )}
            />
          )}
          {!!data.data?.serviceErrors.length && (
            <AlertBanner
              tone="error"
              className="my-3"
              title={t('Services indisponibles\u00A0: {names}', {
                names: data.data.serviceErrors.join(', '),
              })}
            />
          )}
          {data.isPending ? (
            <div
              role="status"
              aria-label={t('Chargement des demandes…')}
              className="grid gap-4"
            >
              <span className="sr-only">{t('Chargement des demandes…')}</span>
              <Skeleton variant="rect" height={116} count={3} />
            </div>
          ) : data.isError ? (
            <EmptyState
              role="alert"
              headingAs={SubHeading}
              title={localizeError(
                t,
                data.error,
                'Impossible de charger les demandes.',
              )}
              action={
                <Button variant="secondary" onClick={() => void data.refetch()}>
                  {t('Réessayer')}
                </Button>
              }
            />
          ) : !data.data?.items.length ? (
            <EmptyState
              role="status"
              headingAs={SubHeading}
              icon={<Clock3 size={32} />}
              title={t('Aucune demande de média pour le moment.')}
              action={
                <Button asChild variant="link">
                  <AppLink href="/app">{t('Explorer la bibliothèque')}</AppLink>
                </Button>
              }
            />
          ) : (
            <section
              className="requests-list"
              aria-label={
                administrator ? t('Demandes de médias') : t('Mes demandes')
              }
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {data.data.items.map((item, index) => (
                  <RequestRow
                    key={item.id}
                    className="request-row glass-panel"
                    order={index}
                  >
                    {item.title.poster && (
                      <img
                        className="request-poster"
                        src={item.title.poster}
                        alt=""
                        loading="lazy"
                      />
                    )}
                    <div className="request-body">
                      <div className="request-heading">
                        <div>
                          <p>
                            {t(item.title.type === 'movie' ? 'Film' : 'Série')}{' '}
                            · {item.title.year}
                            {item.is4k ? ' · 4K' : ''}
                          </p>
                          <SubHeading>{item.title.title}</SubHeading>
                        </div>
                        <motion.span
                          key={status(item)}
                          className={`request-status request-status-${item.status}`}
                          initial={{ opacity: 0, y: reduced ? 0 : 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: reduced ? 0 : duration.micro,
                            ease: ease.out,
                          }}
                        >
                          {item.downloads.length ? (
                            <Download size={14} />
                          ) : item.status === 1 ? (
                            <Clock3 size={14} />
                          ) : item.status === 3 || item.status === 4 ? (
                            <X size={14} />
                          ) : (
                            <Check size={14} />
                          )}
                          {t(status(item))}
                        </motion.span>
                      </div>
                      <p className="request-date">
                        {administrator && item.admin && (
                          <>
                            {t('Demandé par')} {item.admin.requestedBy} ·{' '}
                          </>
                        )}
                        {t('Demandé le {date}', { date: date(item.createdAt) })}
                      </p>
                      {item.seasons.length > 0 && (
                        <p>
                          {t('Saisons\u00A0: {seasons}', {
                            seasons: item.seasons.join(', '),
                          })}
                        </p>
                      )}
                      {item.downloads.map((download, i) => (
                        <div className="request-download" key={i}>
                          {download.title && <p>{download.title}</p>}
                          <div
                            role="progressbar"
                            aria-label={t('Progression du téléchargement')}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={download.progress ?? undefined}
                          >
                            <motion.div
                              className="bg-brand-gradient"
                              initial={false}
                              style={{ width: '100%', transformOrigin: 'left' }}
                              animate={{
                                scaleX:
                                  Math.max(
                                    0,
                                    Math.min(100, download.progress ?? 0),
                                  ) / 100,
                              }}
                              transition={{
                                duration: reduced ? 0 : duration.scene,
                              }}
                            />
                          </div>
                          <p>
                            {download.progress == null
                              ? t('Progression indisponible')
                              : formatPercent(
                                  locale,
                                  Math.round(download.progress) / 100,
                                )}
                            {download.remaining
                              ? ` · ${download.remaining}`
                              : ''}{' '}
                            ·{' '}
                            {t(
                              downloadStatuses[
                                download.status.toLowerCase() as keyof typeof downloadStatuses
                              ] ?? 'État inconnu',
                            )}
                            {administrator ? ` (${download.status})` : ''}
                          </p>
                        </div>
                      ))}
                      {administrator && item.admin && (
                        <details className="request-technical">
                          <summary>{t('Informations administrateur')}</summary>
                          <dl>
                            {Object.entries({
                              [t('Demandé par')]: item.admin.requestedBy,
                              [t('Traité par')]: item.admin.modifiedBy,
                              [t('Mis à jour')]: date(item.updatedAt),
                              TMDB: item.title.id,
                              [t('Serveur')]: item.admin.serverId,
                              [t('Profil de qualité')]:
                                item.admin.profileName ?? item.admin.profileId,
                              [t('Dossier')]: item.admin.rootFolder,
                              [t('Identifiant externe')]: item.admin.externalId,
                            })
                              .filter(
                                ([, value]) => value != null && value !== '',
                              )
                              .map(([key, value]) => (
                                <div key={key}>
                                  <dt>{key}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                          </dl>
                          {item.admin.serviceUrl && (
                            <a
                              href={item.admin.serviceUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {t('Ouvrir le service')}
                            </a>
                          )}
                        </details>
                      )}
                      {(() => {
                        const isAvailable =
                          item.status === 5 || item.title.mediaStatus === 5
                        const showCancel = !administrator && item.status === 1
                        const showAdminActions =
                          administrator &&
                          (item.status === 1 || item.status === 4)
                        if (!isAvailable && !showCancel && !showAdminActions)
                          return null
                        const watchHref = item.title.jellyfinMediaId
                          ? `/app?media=${encodeURIComponent(item.title.jellyfinMediaId)}`
                          : `/app?q=${encodeURIComponent(item.title.title)}`
                        return (
                          <div className="request-actions">
                            {isAvailable && (
                              <Button asChild variant="primary" size="sm">
                                <AppLink href={watchHref}>
                                  <Play size={15} aria-hidden="true" />
                                  {t('Voir / Lire')}
                                </AppLink>
                              </Button>
                            )}
                            {showCancel && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={
                                  cancel.isPending &&
                                  cancel.variables === item.id
                                }
                                onClick={() => cancel.mutate(item.id)}
                              >
                                <X size={16} aria-hidden="true" />
                                {t('Annuler la demande')}
                              </Button>
                            )}
                            {administrator &&
                              item.status === 1 &&
                              (rejecting === item.id ? (
                                <>
                                  <span>
                                    {t('Refuser cette demande\u00A0?')}
                                  </span>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={decision.isPending}
                                    onClick={() =>
                                      decision.mutate({
                                        id: item.id,
                                        action: 'decline',
                                      })
                                    }
                                  >
                                    {t('Confirmer le refus')}
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setRejecting(undefined)}
                                  >
                                    {t('Annuler')}
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    disabled={decision.isPending}
                                    onClick={() =>
                                      decision.mutate({
                                        id: item.id,
                                        action: 'approve',
                                      })
                                    }
                                  >
                                    <Check size={16} aria-hidden="true" />
                                    {t('Approuver')}
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={decision.isPending}
                                    onClick={() => setRejecting(item.id)}
                                  >
                                    <X size={16} aria-hidden="true" />
                                    {t('Refuser')}
                                  </Button>
                                </>
                              ))}
                            {administrator && item.status === 4 && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={decision.isPending}
                                onClick={() =>
                                  decision.mutate({
                                    id: item.id,
                                    action: 'retry',
                                  })
                                }
                              >
                                <RotateCcw size={16} aria-hidden="true" />
                                {t('Réessayer')}
                              </Button>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  </RequestRow>
                ))}
              </AnimatePresence>
            </section>
          )}
          {data.data && data.data.pages > 1 && (
            <nav className="request-pagination" aria-label={t('Pagination')}>
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || data.isFetching}
                onClick={() => setPage(page - 1)}
              >
                {t('Précédent')}
              </Button>
              <span>
                {page} / {data.data.pages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.data.pages || data.isFetching}
                onClick={() => setPage(page + 1)}
              >
                {t('Suivant')}
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  )
  return embedded ? (
    content
  ) : (
    <MemberPageShell variant="page" account={account} backHref="/app">
      {content}
    </MemberPageShell>
  )
}
