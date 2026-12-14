import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Captions, Clapperboard, Users } from 'lucide-react'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { listRegistrations } from './account-api.ts'
import { getRequestOptions } from './requests-api.ts'
import { getSubtitleRequests } from './subtitles-api.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import { AdminUsers } from './AdminUsers.tsx'
import { RequestsPage } from './RequestsPage.tsx'
import { SubtitleRequests } from './SubtitleRequests.tsx'
import { AppLink } from './ui/AppLink.tsx'
import { JellyfinStatus } from './ui/JellyfinStatus.tsx'
import { MemberPageShell } from './ui/MemberPageShell.tsx'
import type { MemberShellAccount } from './ui/member-shell-account.ts'
import { useAppLocation } from './use-app-route.ts'
import './admin.css'

const sections = {
  users: { label: 'Utilisateurs', icon: Users },
  media: { label: 'Demandes de médias', icon: Clapperboard },
  subtitles: { label: 'Demandes de sous-titres', icon: Captions },
} as const
type Section = keyof typeof sections

export function AdminDashboard({
  session,
  initialSection,
  account,
}: {
  session: JellyfinSession
  initialSection?: Section
  account?: MemberShellAccount
}) {
  const { t } = useI18n()
  const loc = useAppLocation()
  const [storySection, setStorySection] = useState<Section>(
    () => initialSection ?? 'users',
  )
  const section: Section = initialSection
    ? storySection
    : loc.destination.kind === 'admin'
      ? loc.destination.section
      : 'users'

  const registrations = useQuery({
    queryKey: ['registrations', session.deviceId],
    queryFn: ({ signal }) => listRegistrations(session, signal),
    retry: false,
    gcTime: 0,
  })
  const requestOptions = useQuery({
    queryKey: ['request-options', session],
    queryFn: ({ signal }) => getRequestOptions(session, signal),
    staleTime: 30000,
    retry: false,
  })
  const subtitleRequests = useQuery({
    queryKey: ['subtitle-requests', session, true, 1, 'PENDING'],
    queryFn: ({ signal }) =>
      getSubtitleRequests(session, true, 1, 'PENDING', signal),
    staleTime: 30000,
    retry: false,
  })
  const pendingCounts: Record<Section, number> = {
    users:
      registrations.data?.filter(
        (entry) =>
          entry.status === 'PENDING' || entry.status === 'PROVISIONING',
      ).length ?? 0,
    media: requestOptions.data?.counts?.pending ?? 0,
    subtitles: subtitleRequests.data?.total ?? 0,
  }

  return (
    <MemberPageShell variant="page" account={account} backHref="/app">
      <div className="admin-dashboard">
        <h1>{t('Administration')}</h1>
        <div className="admin-layout">
          <aside className="admin-sidebar">
            <nav aria-label={t('Administration')} className="admin-navigation">
              {(Object.keys(sections) as Section[]).map((key) => {
                const { label, icon: Icon } = sections[key]
                const href =
                  key === 'users' ? '/admin' : `/admin?section=${key}`
                const pending = pendingCounts[key]
                return (
                  <AppLink
                    key={key}
                    href={href}
                    aria-label={t(label)}
                    title={
                      pending > 0
                        ? t('{count} en attente', { count: pending })
                        : undefined
                    }
                    aria-current={section === key ? 'page' : undefined}
                    onClick={
                      initialSection
                        ? (event) => {
                            if (
                              event.button !== 0 ||
                              event.metaKey ||
                              event.ctrlKey ||
                              event.shiftKey ||
                              event.altKey
                            )
                              return
                            event.preventDefault()
                            setStorySection(key)
                          }
                        : undefined
                    }
                  >
                    <Icon size={19} aria-hidden="true" />
                    <span>{t(label)}</span>
                    {pending > 0 && (
                      <span className="admin-nav-badge" aria-hidden="true">
                        {pending}
                      </span>
                    )}
                  </AppLink>
                )
              })}
            </nav>
            <JellyfinStatus compact />
          </aside>
          <div className="admin-content">
            {section === 'users' && <AdminUsers session={session} />}
            {section === 'media' && (
              <RequestsPage session={session} administrator embedded />
            )}
            {section === 'subtitles' && (
              <SubtitleRequests session={session} administrator embedded />
            )}
          </div>
        </div>
      </div>
    </MemberPageShell>
  )
}
