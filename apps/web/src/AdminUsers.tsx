import { useId, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import {
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  RotateCcw,
  Search,
  Settings2,
  UserRound,
  UserRoundPlus,
} from 'lucide-react'
import type { AdminUser, JellyfinSession } from '@hollyfilms/shared/accounts'
import { listAdminUsers, setAdminUserAccess } from './account-api.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import { localizeText, pluralCategory } from './i18n/messages.ts'
import { spring } from './motion/tokens.ts'
import { usePerformanceReducedMotion } from './performance/PerformanceProvider.tsx'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { Skeleton } from './ui/Skeleton.tsx'
import { TextInput } from './ui/TextInput.tsx'
import { lockBodyScroll } from './ui/body-scroll-lock.ts'
import { AdminUserEditor } from './AdminUserEditor.tsx'
import { AdminPage } from './AdminPage.tsx'
import './admin.css'

const filters = {
  all: 'Tous les comptes',
  active: 'Actifs',
  disabled: 'Suspendus',
  administrator: 'Administrateurs',
} as const
type UserFilter = keyof typeof filters

export function AdminUsers({ session }: { session: JellyfinSession }) {
  const { t, locale } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const indicator = useId()
  const cache = useQueryClient()
  const queryKey = ['admin-users', session.deviceId]
  const registrationsKey = ['registrations', session.deviceId]
  const fetchingRegistrations = useIsFetching({ queryKey: registrationsKey })
  function refreshAccounts() {
    void cache.invalidateQueries({ queryKey })
    void cache.invalidateQueries({ queryKey: registrationsKey })
  }
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<UserFilter>('all')
  const [selected, setSelected] = useState<AdminUser>()
  const [editor, setEditor] = useState<AdminUser | 'create'>()
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const dialogTrigger = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const confirmTitle = useId()
  const confirmDescription = useId()
  const users = useQuery({
    queryKey,
    queryFn: ({ signal }) => listAdminUsers(session, signal),
    retry: false,
    gcTime: 0,
  })
  const update = useMutation({
    mutationFn: (user: AdminUser) =>
      setAdminUserAccess(session, user.id, !user.disabled),
    onSuccess: (_data, user) => {
      cache.setQueryData<AdminUser[]>(queryKey, (current) =>
        current?.map((row) =>
          row.id === user.id ? { ...row, disabled: !user.disabled } : row,
        ),
      )
      setNotice(
        t(
          user.disabled
            ? 'Accès rétabli pour {name}.'
            : 'Accès suspendu pour {name}.',
          { name: user.displayName ?? user.username },
        ),
      )
      setSelected(undefined)
    },
    onSettled: () => cache.invalidateQueries({ queryKey }),
  })
  useLayoutEffect(() => {
    const modal = dialog.current
    if (!selected || !modal) return
    const trigger = dialogTrigger.current
    const input = searchInput.current
    const unlockScroll = lockBodyScroll()
    modal.showModal()
    return () => {
      modal.close()
      unlockScroll()
      const focus = trigger?.isConnected ? trigger : input
      focus?.focus({ preventScroll: true })
    }
  }, [selected])

  const directory = [...(users.data ?? [])].sort((a, b) =>
    (a.displayName ?? a.username).localeCompare(
      b.displayName ?? b.username,
      locale,
    ),
  )
  const needle = search.trim().toLocaleLowerCase(locale)
  const visible = directory.filter(
    (user) =>
      (user.username.toLocaleLowerCase(locale).includes(needle) ||
        user.displayName?.toLocaleLowerCase(locale).includes(needle)) &&
      (filter === 'all' ||
        (filter === 'administrator' && user.administrator) ||
        (filter === 'disabled' && user.disabled && !user.setupPending) ||
        (filter === 'active' && !user.disabled && !user.setupPending)),
  )
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })

  return (
    <section aria-labelledby="admin-users-heading">
      <div className="admin-section-heading admin-accounts-heading">
        <h2 id="admin-users-heading">{t('Utilisateurs')}</h2>
        <div className="admin-account-actions">
          <Button
            onClick={refreshAccounts}
            disabled={users.isFetching || fetchingRegistrations > 0}
            className="admin-refresh"
          >
            <RotateCcw size={15} aria-hidden="true" />
            {t('Actualiser')}
          </Button>
          <Button
            variant="primary"
            className="admin-refresh"
            onClick={() => setEditor('create')}
          >
            <UserRoundPlus size={16} aria-hidden="true" />
            {t('Ajouter un utilisateur')}
          </Button>
        </div>
      </div>
      <AdminPage session={session} />
      <section
        className="admin-inbox"
        aria-labelledby="admin-directory-heading"
      >
        <div className="admin-inbox-heading">
          <h3 id="admin-directory-heading">{t('Tous les comptes')}</h3>
        </div>
        <div className="admin-user-toolbar">
          <div className="admin-user-search relative min-w-[min(220px,100%)] flex-1">
            <Search
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <TextInput
              type="search"
              ref={searchInput}
              className="pl-10"
              placeholder={t('Rechercher un utilisateur')}
              aria-label={t('Rechercher un utilisateur')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
        <div
          className="admin-filters"
          role="group"
          aria-label={t('Filtrer les utilisateurs')}
        >
          {(Object.keys(filters) as UserFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {filter === key && (
                <motion.span
                  className="selection-light"
                  aria-hidden="true"
                  layoutId={reduced ? undefined : indicator}
                  transition={spring.control}
                />
              )}
              {t(filters[key])}
            </button>
          ))}
        </div>
        {users.isPending && (
          <div
            role="status"
            aria-label={t('Chargement…')}
            className="grid gap-3"
          >
            <span className="sr-only">{t('Chargement…')}</span>
            <Skeleton variant="rect" height={72} count={3} />
          </div>
        )}
        {users.isError && (
          <AlertBanner
            tone="error"
            className="mb-4"
            title={localizeText(
              t,
              users.error.message,
              'Impossible de consulter les comptes.',
            )}
          />
        )}
        {users.data && (
          <>
            <p className="admin-user-count" role="status">
              {t(
                pluralCategory(locale, directory.length) === 'one'
                  ? '{count} sur {total} compte'
                  : '{count} sur {total} comptes',
                {
                  count: visible.length,
                  total: directory.length,
                },
              )}
            </p>
            {notice && (
              <AlertBanner
                tone="success"
                role="status"
                className="mb-3"
                title={notice}
              />
            )}
            {visible.length === 0 ? (
              <EmptyState
                role="status"
                headingAs="h3"
                title={t('Aucun utilisateur trouvé.')}
              />
            ) : (
              <ul className="admin-requests" aria-label={t('Utilisateurs')}>
                {visible.map((user) => {
                  const name = user.displayName ?? user.username
                  const origin =
                    user.registrationMethod === 'GOOGLE'
                      ? 'Google'
                      : user.registrationMethod
                        ? 'HollyFilms'
                        : 'Jellyfin'
                  const status = user.setupPending
                    ? 'AWAITING_PASSWORD'
                    : user.disabled
                      ? 'DISABLED'
                      : 'ACTIVE'
                  const activity = user.lastActivityAt
                    ? new Date(user.lastActivityAt)
                    : null
                  const action = t(
                    user.disabled ? 'Rétablir l’accès' : 'Suspendre l’accès',
                  )
                  return (
                    <li key={user.id}>
                      <span className="admin-request-avatar" aria-hidden="true">
                        <UserRound size={19} />
                      </span>
                      <div className="admin-request-copy">
                        <p className="admin-request-name">{name}</p>
                        <p className="admin-request-meta">
                          {origin} ·{' '}
                          {t(user.administrator ? 'Administrateur' : 'Membre')}
                          {activity && Number.isFinite(activity.getTime()) && (
                            <>
                              {' '}
                              ·{' '}
                              {t('Dernière activité le {date}', {
                                date: date.format(activity),
                              })}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="admin-user-statuses">
                        <span className="admin-status" data-status={status}>
                          {t(
                            user.setupPending
                              ? 'Inscription en cours'
                              : user.disabled
                                ? 'Accès suspendu'
                                : 'Accès actif',
                          )}
                        </span>
                        {user.hidden && (
                          <span
                            className="admin-status"
                            title={t(
                              'Le masquage concerne le sélecteur de comptes Jellyfin. Les autorisations de connexion sont indépendantes.',
                            )}
                          >
                            {t('Masqué à la connexion')}
                          </span>
                        )}
                      </div>
                      <div className="admin-user-row-actions">
                        {user.canChangeAccess && (
                          <Button
                            aria-label={`${action} · ${name}`}
                            onClick={(event) => {
                              dialogTrigger.current = event.currentTarget
                              update.reset()
                              setNotice('')
                              setSelected(user)
                            }}
                          >
                            {action}
                          </Button>
                        )}
                        <Button
                          aria-label={t('Gérer {name}', { name })}
                          onClick={() => setEditor(user)}
                          className="admin-refresh"
                        >
                          <Settings2 size={16} aria-hidden="true" />
                          {t('Gérer')}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </section>
      {selected && (
        <dialog
          ref={dialog}
          className="admin-confirm"
          aria-labelledby={confirmTitle}
          aria-describedby={confirmDescription}
          onCancel={(event) => {
            event.preventDefault()
            if (!update.isPending) setSelected(undefined)
          }}
        >
          <h3 id={confirmTitle}>
            {t(selected.disabled ? 'Rétablir l’accès' : 'Suspendre l’accès')}
          </h3>
          <p id={confirmDescription}>
            {t(
              selected.disabled
                ? '{name} pourra à nouveau se connecter.'
                : '{name} sera déconnecté et ne pourra plus se connecter jusqu’au rétablissement de son accès.',
              { name: selected.displayName ?? selected.username },
            )}
          </p>
          {update.isError && (
            <AlertBanner
              tone="error"
              title={localizeText(
                t,
                update.error.message,
                'Impossible d’effectuer cette action. Réessayez.',
              )}
            />
          )}
          <div className="admin-request-actions">
            <Button
              disabled={update.isPending}
              onClick={() => setSelected(undefined)}
            >
              {t('Annuler')}
            </Button>
            <Button
              variant="primary"
              disabled={update.isPending}
              onClick={() => update.mutate(selected)}
            >
              {t(
                update.isPending
                  ? 'En cours…'
                  : selected.disabled
                    ? 'Rétablir l’accès'
                    : 'Suspendre l’accès',
              )}
            </Button>
          </div>
        </dialog>
      )}
      {editor && (
        <AdminUserEditor
          session={session}
          account={editor === 'create' ? undefined : editor}
          onClose={() => setEditor(undefined)}
          onChanged={refreshAccounts}
        />
      )}
    </section>
  )
}
