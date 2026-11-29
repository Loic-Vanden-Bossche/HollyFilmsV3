import { useState } from 'react'
import { Captions, Clapperboard, Users } from 'lucide-react'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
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
                return (
                  <AppLink
                    key={key}
                    href={href}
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
                    {t(label)}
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
