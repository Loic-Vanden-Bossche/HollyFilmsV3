import { useI18n } from './i18n/I18nProvider.tsx'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatNumber, localizeText } from './i18n/messages.ts'
import { useId, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { spring } from './motion/tokens.ts'
import { RequestRow } from './ui/RequestRow.tsx'
import { usePerformanceReducedMotion } from './performance/PerformanceProvider.tsx'
import type {
  JellyfinSession,
  RegistrationSummary,
} from '@hollyfilms/shared/accounts'
import { decideRegistration, listRegistrations } from './account-api.ts'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { Skeleton } from './ui/Skeleton.tsx'
import { TextInput } from './ui/TextInput.tsx'
import { ClickSpark } from './components/reactbits/Effects.tsx'
import './admin.css'

const statuses = {
  PENDING: 'En attente',
  PROVISIONING: 'Création en cours',
  AWAITING_PASSWORD: 'Approuvée · 1ʳᵉ connexion',
  ACTIVE: 'Active',
  REJECTED: 'Refusée',
} as const satisfies Record<RegistrationSummary['status'], string>

function registrationName(registration: RegistrationSummary) {
  return (
    registration.googleName ?? registration.googleEmail ?? registration.username
  )
}

export function AdminPage({ session }: { session: JellyfinSession }) {
  const { t, locale } = useI18n()
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const [filter, setFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected'
  >('pending')
  const reduced = usePerformanceReducedMotion()
  const indicator = useId()
  const [success, setSuccess] = useState({ id: '', burst: 0 })
  const [confirmation, setConfirmation] = useState<{
    id: string
    action: 'reject' | 'reapprove'
  }>()
  const resetPasswordFor =
    confirmation?.action === 'reapprove' ? confirmation.id : undefined
  const cache = useQueryClient()
  const queryKey = ['registrations', session.deviceId]
  const registrations = useQuery({
    queryKey,
    queryFn: ({ signal }) => listRegistrations(session, signal),
    retry: false,
    gcTime: 0,
  })
  const decision = useMutation({
    gcTime: 0,
    mutationFn: ({
      id,
      action,
      password,
    }: {
      id: string
      action: 'approve' | 'reject' | 'reapprove'
      password?: string
    }) => decideRegistration(session, id, action, password),
    onSuccess: (_data, variables) => {
      if (variables.action !== 'reject')
        setSuccess((value) => ({ id: variables.id, burst: value.burst + 1 }))
      setConfirmation(undefined)
    },
    onSettled: async (_data, error, variables) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey }),
        cache.invalidateQueries({
          queryKey: ['admin-users', session.deviceId],
        }),
      ])
      if (!error && variables.password) decision.reset()
    },
  })

  const requests = registrations.data ?? []
  const groups = {
    all: requests,
    pending: requests.filter(
      ({ status }) => status === 'PENDING' || status === 'PROVISIONING',
    ),
    approved: requests.filter(
      ({ status }) => status === 'ACTIVE' || status === 'AWAITING_PASSWORD',
    ),
    rejected: requests.filter(({ status }) => status === 'REJECTED'),
  }
  const visible = groups[filter]

  return (
    <section
      className="admin-inbox admin-registration-inbox"
      aria-labelledby="admin-registrations-heading"
    >
      <div className="admin-inbox-heading">
        <h2 id="admin-registrations-heading">{t('Demandes d’inscription')}</h2>
      </div>
      <div
        className="admin-filters"
        role="group"
        aria-label={t('Filtrer les demandes')}
      >
        {(
          [
            ['pending', t('À traiter')],
            ['all', t('Toutes')],
            ['approved', t('Approuvées')],
            ['rejected', t('Refusées')],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => {
              setFilter(value)
              setConfirmation(undefined)
            }}
          >
            {filter === value && (
              <motion.span
                className="selection-light"
                aria-hidden="true"
                layoutId={reduced ? undefined : indicator}
                transition={spring.control}
              />
            )}
            {label}
            {registrations.isSuccess && (
              <span className="admin-filter-count">{` (${formatNumber(locale, groups[value].length)})`}</span>
            )}
          </button>
        ))}
      </div>
      {registrations.isPending && (
        <div
          role="status"
          aria-label={t('Chargement…')}
          className="mt-4 grid gap-3"
        >
          <span className="sr-only">{t('Chargement…')}</span>
          <Skeleton variant="rect" height={84} count={2} />
        </div>
      )}
      {registrations.isError && (
        <AlertBanner
          tone="error"
          className="mt-4"
          title={localizeText(
            t,
            registrations.error.message,
            'Impossible de consulter les comptes.',
          )}
        />
      )}
      {registrations.isSuccess && visible.length === 0 && (
        <EmptyState
          role="status"
          headingAs="h3"
          className="admin-empty"
          title={
            requests.length === 0
              ? t('Aucune demande d’inscription pour le moment.')
              : t('Aucune demande dans cette catégorie.')
          }
        />
      )}
      {decision.isError && (
        <AlertBanner
          tone="error"
          className="mt-4"
          title={localizeText(
            t,
            decision.error.message,
            'Impossible d’effectuer cette action. Réessayez.',
          )}
        />
      )}
      {registrations.isSuccess && (
        <ul className="admin-requests" aria-label={t('Demandes d’inscription')}>
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((registration, index) => (
              <RequestRow key={registration.id} as="li" order={index}>
                <div className="admin-request-avatar" aria-hidden="true">
                  {success.id === registration.id && (
                    <ClickSpark burst={success.burst} />
                  )}
                  {registrationName(registration).slice(0, 1).toUpperCase()}
                </div>
                <div className="admin-request-copy">
                  <p className="admin-request-name">
                    {registrationName(registration)}
                  </p>
                  <p className="admin-request-meta">
                    {registration.method === 'GOOGLE'
                      ? 'Google'
                      : t('Mot de passe')}{' '}
                    · {date.format(new Date(registration.createdAt))}
                  </p>
                  {registration.googleName && registration.googleEmail && (
                    <p className="admin-request-meta break-words">
                      {registration.googleEmail}
                    </p>
                  )}
                  {registration.decidedAt && registration.decidedBy && (
                    <p className="text-xs break-words text-muted-foreground">
                      {t('Décision du {date} · Admin {name}', {
                        date: date.format(new Date(registration.decidedAt)),
                        name: registration.decidedBy,
                      })}
                    </p>
                  )}
                  {registration.lastError && (
                    <p className="text-sm text-destructive">
                      {localizeText(
                        t,
                        registration.lastError,
                        'La création du compte a échoué. Réessayez.',
                      )}
                    </p>
                  )}
                </div>
                <span
                  key={registration.status}
                  className="admin-status"
                  data-status={registration.status}
                >
                  {t(statuses[registration.status])}
                </span>
                {registration.canReapprove &&
                  resetPasswordFor === registration.id && (
                    <form
                      className="grid max-w-sm min-w-0 gap-3"
                      onSubmit={(event) => {
                        event.preventDefault()
                        const password = new FormData(event.currentTarget).get(
                          'password',
                        )
                        if (typeof password === 'string')
                          decision.mutate({
                            id: registration.id,
                            action: 'reapprove',
                            password,
                          })
                      }}
                    >
                      <p className="text-sm break-words text-muted-foreground">
                        {t(
                          'Le refus a effacé le mot de passe initial. Définissez un nouveau mot de passe et transmettez-le à {name}.',
                          { name: registrationName(registration) },
                        )}
                      </p>
                      <label className="grid gap-1 text-sm">
                        {t('Nouveau mot de passe')}
                        <TextInput
                          autoFocus
                          type="password"
                          name="password"
                          autoComplete="new-password"
                          placeholder={t('8 caractères minimum')}
                          title={t('8 caractères minimum')}
                          pattern="(?=.*\S).{8,}"
                          minLength={8}
                          maxLength={1024}
                          required
                          disabled={decision.isPending}
                        />
                      </label>
                      <div className="admin-request-actions">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={decision.isPending}
                        >
                          {t('Approuver')}
                        </Button>
                        <Button
                          disabled={decision.isPending}
                          onClick={() => {
                            decision.reset()
                            setConfirmation(undefined)
                          }}
                        >
                          {t('Annuler')}
                        </Button>
                      </div>
                    </form>
                  )}
                {((registration.canReapprove &&
                  resetPasswordFor !== registration.id) ||
                  registration.status === 'PENDING' ||
                  registration.status === 'PROVISIONING') && (
                  <div className="admin-request-actions">
                    {registration.status === 'PENDING' &&
                    confirmation?.id === registration.id &&
                    confirmation.action === 'reject' ? (
                      <div
                        role="alertdialog"
                        aria-label={t('Refuser cette inscription\u00A0?')}
                        className="admin-request-actions"
                      >
                        <span className="text-sm text-muted-foreground">
                          {t('La demande de {name} sera refusée.', {
                            name: registrationName(registration),
                          })}
                        </span>
                        <Button
                          variant="destructive"
                          disabled={decision.isPending}
                          onClick={() =>
                            decision.mutate({
                              id: registration.id,
                              action: 'reject',
                            })
                          }
                        >
                          {decision.isPending
                            ? t('En cours…')
                            : t('Confirmer le refus')}
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={decision.isPending}
                          onClick={() => setConfirmation(undefined)}
                        >
                          {t('Annuler')}
                        </Button>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          disabled={decision.isPending}
                          onClick={() => {
                            if (
                              registration.canReapprove &&
                              registration.method === 'PASSWORD'
                            ) {
                              decision.reset()
                              setConfirmation({
                                id: registration.id,
                                action: 'reapprove',
                              })
                              return
                            }
                            decision.mutate({
                              id: registration.id,
                              action: registration.canReapprove
                                ? 'reapprove'
                                : 'approve',
                            })
                          }}
                        >
                          {registration.status === 'PROVISIONING'
                            ? t('Réessayer')
                            : t('Approuver')}
                        </Button>
                        {registration.status === 'PENDING' && (
                          <Button
                            variant="destructive"
                            disabled={decision.isPending}
                            onClick={() => {
                              decision.reset()
                              setConfirmation({
                                id: registration.id,
                                action: 'reject',
                              })
                            }}
                          >
                            {t('Refuser')}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </RequestRow>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  )
}
