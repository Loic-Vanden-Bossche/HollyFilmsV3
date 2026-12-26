import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { useMutation } from '@tanstack/react-query'
import { Bell, BellRing, Check, CheckCheck, Settings2 } from 'lucide-react'
import { useI18n } from './i18n/I18nProvider.tsx'
import { localizeText } from './i18n/messages.ts'
import { markNotificationsRead } from './notification-api.ts'
import { useNotificationInbox } from './notification-inbox.ts'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { AppLink } from './ui/AppLink.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { MemberPageShell } from './ui/MemberPageShell.tsx'
import type { MemberShellAccount } from './ui/member-shell-account.ts'
import { Skeleton } from './ui/Skeleton.tsx'

export function NotificationsPage({
  session,
  userId,
  account,
}: {
  session: JellyfinSession
  userId: string
  account?: MemberShellAccount
}) {
  const { t, locale } = useI18n()
  const inbox = useNotificationInbox(session, userId)
  const read = useMutation({
    mutationFn: (id: string | undefined) => markNotificationsRead(session, id),
    onSuccess: async () => {
      await inbox.refetch()
    },
  })
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const data = inbox.data?.pages[0]
  const items = inbox.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <MemberPageShell
      variant="page"
      account={account}
      backHref="/app"
      mainClassName="notifications-page"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          {t('Notifications')}
        </h1>
        <Button asChild variant="link" size="sm">
          <AppLink href="/profile#device-notifications">
            <Settings2 size={16} aria-hidden="true" />
            {t('Réglages de l’appareil')}
          </AppLink>
        </Button>
      </div>
      {data && data.items.length > 0 && (
        <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <span className="text-sm text-muted-foreground" role="status">
            {data.unread
              ? t('Non lues · {count}', { count: data.unread })
              : t('Tout est lu')}
          </span>
          {data.unread > 0 && (
            <Button
              variant="link"
              disabled={read.isPending}
              onClick={() => read.mutate(undefined)}
              className="inline-flex items-center gap-2"
            >
              <CheckCheck size={16} aria-hidden="true" />
              {t('Tout marquer comme lu')}
            </Button>
          )}
        </div>
      )}
      {inbox.isPending && (
        <div
          role="status"
          aria-label={t('Chargement des notifications…')}
          className="my-6 grid gap-4"
        >
          <span className="sr-only">{t('Chargement des notifications…')}</span>
          <Skeleton variant="rect" height={84} count={3} />
        </div>
      )}
      {inbox.isError && !inbox.isFetchNextPageError && (
        <AlertBanner
          tone="error"
          className="my-6"
          title={t('Impossible de charger les notifications.')}
          action={
            <Button variant="secondary" onClick={() => void inbox.refetch()}>
              {t('Réessayer')}
            </Button>
          }
        />
      )}
      {read.isError && (
        <AlertBanner
          tone="error"
          className="my-3"
          title={t('La lecture de la notification n’a pas été enregistrée.')}
        />
      )}
      {data && data.items.length === 0 && (
        <EmptyState
          className="mt-10"
          icon={<Bell size={26} />}
          title={t('Aucune notification pour le moment')}
          description={t(
            'Les nouvelles concernant vos demandes apparaîtront ici.',
          )}
        />
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-border">
          {items.map((item) => {
            const unread = !item.readAt
            const Icon = unread ? BellRing : Bell
            const path = [
              '/requests',
              '/requests?section=subtitles',
              '/profile',
            ].includes(item.url)
              ? item.url
              : '/requests'
            const destination = new URL(path, location.origin)
            if (unread) destination.searchParams.set('notice', item.id)
            return (
              <li
                key={item.id}
                className="flex items-start gap-3 py-5 sm:gap-4"
              >
                <Icon
                  size={18}
                  className={
                    unread
                      ? 'mt-1 shrink-0 text-primary'
                      : 'mt-1 shrink-0 text-muted-foreground'
                  }
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <AppLink
                    href={destination.pathname + destination.search}
                    className="font-semibold hover:underline"
                  >
                    {localizeText(t, item.title)}
                  </AppLink>
                  <p className="mt-1 text-sm break-words text-muted-foreground">
                    {localizeText(
                      t,
                      item.body ===
                        'Ouvre tes demandes pour consulter la mise à jour.'
                        ? 'Ouvrez vos demandes pour consulter la mise à jour.'
                        : item.body,
                    )}
                  </p>
                  <time
                    dateTime={item.createdAt}
                    className="mt-2 block text-xs text-muted-foreground"
                  >
                    {date.format(new Date(item.createdAt))}
                  </time>
                </div>
                {unread && (
                  <Button
                    variant="link"
                    className="inline-flex min-w-11 items-center justify-center gap-2 self-center"
                    aria-label={t('Marquer comme lu · {title}', {
                      title: localizeText(t, item.title),
                    })}
                    disabled={read.isPending}
                    onClick={() => read.mutate(item.id)}
                  >
                    <Check size={17} aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {t('Marquer comme lu')}
                    </span>
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {inbox.isFetchNextPageError && (
        <AlertBanner
          tone="error"
          className="my-3"
          title={t('Impossible de charger les notifications.')}
        />
      )}
      {inbox.hasNextPage && (
        <Button
          variant="secondary"
          disabled={inbox.isFetching}
          onClick={() => void inbox.fetchNextPage({ cancelRefetch: false })}
        >
          {inbox.isFetchNextPageError
            ? t('Réessayer')
            : t('Notifications précédentes')}
        </Button>
      )}
    </MemberPageShell>
  )
}
