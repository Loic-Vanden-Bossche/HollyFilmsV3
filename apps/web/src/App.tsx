import { localizeText } from './i18n/messages.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import {
  QueryClient,
  QueryClientProvider,
  skipToken,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  lazy,
  Suspense,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  authOptions,
  getShowcase,
  signInPassword,
  statusNotice,
} from './account-api.ts'
import { LandingPage } from './LandingPage.tsx'
import { ArtworkHeroProvider } from './ui/ArtworkHero.tsx'
import type { GoogleReturn } from './account-api.ts'
import {
  endJellyfinSession,
  getJellyfinUser,
  isJellyfinAccessDenied,
} from '@hollyfilms/shared/jellyfin'

type JellyfinUser = Awaited<ReturnType<typeof getJellyfinUser>>
import { LoginForm } from './LoginForm.tsx'
import {
  clearSession,
  readSession,
  subscribeToSession,
  writeSession,
} from './session.ts'
import { Compass } from 'lucide-react'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { AppLink } from './ui/AppLink.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { MemberPageShell } from './ui/MemberPageShell.tsx'
import { Wordmark } from './ui/Wordmark.tsx'
import { GlassPanel } from './ui/GlassPanel.tsx'
import { JellyfinStatus } from './ui/JellyfinStatus.tsx'
import {
  MemberShellAccountContext,
  type MemberShellAccount,
} from './ui/member-shell-account.ts'
import { PlaybackRouteStatus } from './ui/PlaybackRouteStatus.tsx'
import { isPrivateDestination, type AppDestination } from './app-route.ts'
import {
  navigateApp,
  navigateTo,
  takeAppReturn,
  useAppLocation,
  useAppRoute,
} from './use-app-route.ts'
import { useProfile } from './use-profile.ts'
import { useNotificationInbox } from './notification-inbox.ts'
import { usePerformanceController } from './performance/PerformanceProvider.tsx'
import { bindPerformancePreference } from './performance/preferences.ts'
import { releaseDeviceNotifications } from './pwa/notifications.ts'
import { setPwaViewer } from './pwa/runtime.ts'
import { markNotificationsRead } from './notification-api.ts'

const jellyfinUrl = new URL('/jellyfin', window.location.origin).href
const HOME_INTRO_STORAGE_KEY = 'hollyfilms.home.intro.seen'
function readHomeIntroSeen() {
  try {
    return window.sessionStorage.getItem(HOME_INTRO_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
const AdminDashboard = lazy(() =>
  import('./AdminDashboard.tsx').then((module) => ({
    default: module.AdminDashboard,
  })),
)
type HomeModule = typeof import('./HomeScreen.tsx')
let homeImport: Promise<HomeModule> | undefined
let loadedHome: HomeModule | undefined
function loadHomeScreen() {
  homeImport ??= import('./HomeScreen.tsx').then(
    (module) => {
      loadedHome = module
      return module
    },
    (error) => {
      homeImport = undefined
      throw error
    },
  )
  return homeImport
}
function HomeScreen(props: React.ComponentProps<HomeModule['HomeScreen']>) {
  const { HomeScreen: Catalogue } = loadedHome ?? use(loadHomeScreen())
  return <Catalogue {...props} />
}
const ProfileScreen = lazy(() =>
  import('./ProfileScreen.tsx').then((module) => ({
    default: module.ProfileScreen,
  })),
)
const RequestsPage = lazy(() =>
  import('./RequestsPage.tsx').then((module) => ({
    default: module.RequestsPage,
  })),
)
const NotificationsPage = lazy(() =>
  import('./NotificationsPage.tsx').then((module) => ({
    default: module.NotificationsPage,
  })),
)

export default function App({
  googleReturn,
}: {
  googleReturn?: Promise<GoogleReturn>
}) {
  const [scope, setScope] = useState(() => ({
    session: readSession(),
    client: new QueryClient(),
    generation: 0,
  }))
  const setSession = useCallback((session: JellyfinSession | null) => {
    setScope((previous) =>
      previous.session?.accessToken === session?.accessToken &&
      previous.session?.deviceId === session?.deviceId
        ? previous
        : {
            session,
            client: new QueryClient(),
            generation: previous.generation + 1,
          },
    )
  }, [])
  const previousClient = useRef(scope.client)
  useEffect(() => {
    if (previousClient.current !== scope.client) {
      previousClient.current.clear()
      previousClient.current = scope.client
    }
  }, [scope.client])
  useEffect(() => subscribeToSession(setSession), [setSession])
  const [loginNotice, setLoginNotice] = useState<string>()
  const [isCompletingGoogle, setIsCompletingGoogle] = useState(
    Boolean(googleReturn),
  )
  useEffect(() => {
    let mounted = true
    void googleReturn?.then((response) => {
      if (!mounted) return
      setIsCompletingGoogle(false)
      if ('error' in response) {
        setLoginNotice(response.error)
      } else if (response.result.status === 'authenticated') {
        writeSession(response.result.session)
        setSession(response.result.session)
        setLoginNotice(undefined)
        void navigateTo(takeAppReturn(), 'replace')
      } else {
        setLoginNotice(statusNotice(response.result.status))
      }
    })
    return () => {
      mounted = false
    }
  }, [googleReturn, setSession])

  return (
    <QueryClientProvider key={scope.generation} client={scope.client}>
      <ArtworkHeroProvider>
        <SessionRoutes
          key={scope.generation}
          session={scope.session}
          setSession={setSession}
          loginNotice={loginNotice}
          setLoginNotice={setLoginNotice}
          isCompletingGoogle={isCompletingGoogle}
        />
      </ArtworkHeroProvider>
    </QueryClientProvider>
  )
}

function AuthenticatedMemberScope({
  session,
  user,
  inPlaybackOnly,
  isSigningOut,
  onSignOut,
  children,
}: {
  session: JellyfinSession
  user: JellyfinUser
  inPlaybackOnly: boolean
  isSigningOut: boolean
  onSignOut: () => void
  children: ReactNode
}) {
  const profile = useProfile(session, !inPlaybackOnly)
  const inbox = useNotificationInbox(
    session,
    user.id,
    !inPlaybackOnly && !isSigningOut,
  )
  const username = profile.data?.name ?? user.name
  const unreadNotifications = inbox.data?.pages[0]?.unread
  const account = useMemo<MemberShellAccount>(
    () => ({
      username,
      unreadNotifications,
      avatarUrl: profile.avatarUrl,
      isAdmin: user.isAdministrator,
      onSignOut,
      signingOut: isSigningOut,
    }),
    [
      username,
      unreadNotifications,
      profile.avatarUrl,
      user.isAdministrator,
      onSignOut,
      isSigningOut,
    ],
  )
  return (
    <MemberShellAccountContext.Provider value={account}>
      {children}
    </MemberShellAccountContext.Provider>
  )
}

function SessionRoutes({
  session,
  setSession,
  loginNotice,
  setLoginNotice,
  isCompletingGoogle,
}: {
  session: JellyfinSession | null
  setSession: (session: JellyfinSession | null) => void
  loginNotice?: string
  setLoginNotice: (notice: string | undefined) => void
  isCompletingGoogle: boolean
}) {
  const { t } = useI18n()
  const loc = useAppLocation()
  const route = useAppRoute()
  const client = useQueryClient()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [seenHomeIntro, setSeenHomeIntro] = useState(readHomeIntroSeen)
  const markHomeIntroSeen = useCallback(() => {
    try {
      window.sessionStorage.setItem(HOME_INTRO_STORAGE_KEY, '1')
    } catch {}
    setSeenHomeIntro(true)
  }, [])
  const destination: AppDestination = loc.destination
  const isAdminPage = destination.kind === 'admin'
  const isProfilePage = destination.kind === 'profile'
  const isNotificationsPage = destination.kind === 'notifications'
  const isRequestsPage = destination.kind === 'requests'
  const isLibraryPage = destination.kind === 'library'
  const isLoginPage = destination.kind === 'login'
  const isUnknownPage = destination.kind === 'unknown'
  const isPrivatePage = isPrivateDestination(destination)

  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: ({ signal }) => authOptions(signal),
    enabled: !session,
    retry: false,
  })
  const showcase = useQuery({
    queryKey: ['showcase'],
    queryFn: ({ signal }) => getShowcase(signal),
    enabled: (!isPrivatePage && !isUnknownPage) || !session,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  })

  const user = useQuery({
    queryKey: ['jellyfin', 'current-user', session?.deviceId],
    queryFn: session
      ? async ({ signal }) => {
          const verified = getJellyfinUser(jellyfinUrl, session, signal)
          // Give the SDK a turn to send /Users/Me before route dependencies
          // occupy the available HTTP connections on a cold browser.
          if (isLibraryPage)
            window.setTimeout(() => {
              if (!signal.aborted) void loadHomeScreen().catch(() => {})
            }, 0)
          return await verified
        }
      : skipToken,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const sessionRejected = isJellyfinAccessDenied(user.error)
  const viewer =
    session && user.isSuccess && !isSigningOut ? user.data.id : null
  const performanceController = usePerformanceController()
  const isAdministrator = Boolean(viewer && user.data?.isAdministrator)
  useLayoutEffect(
    () =>
      bindPerformancePreference(
        performanceController,
        jellyfinUrl,
        viewer,
        isAdministrator,
      ),
    [performanceController, viewer, isAdministrator],
  )
  useEffect(() => {
    setPwaViewer(viewer)
    return () => setPwaViewer(null)
  }, [viewer])
  useEffect(() => {
    if (
      !session ||
      !user.isSuccess ||
      !isLibraryPage ||
      route.filter !== 'all' ||
      route.search.trim() ||
      route.media ||
      route.play
    )
      return
    let active = true
    void loadHomeScreen().catch(() => {})
    void import('./home-queries.ts')
      .then(({ prefetchHomeRows }) => {
        const current = readSession()
        if (
          active &&
          current?.deviceId === session.deviceId &&
          current.accessToken === session.accessToken
        )
          prefetchHomeRows(client, jellyfinUrl, session, user.data.id)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    client,
    session,
    user.isSuccess,
    user.data?.id,
    isLibraryPage,
    route.filter,
    route.search,
    route.media,
    route.play,
  ])
  useEffect(() => {
    if (session && user.isSuccess && isLoginPage) {
      void navigateTo('/app', 'replace')
    }
  }, [session, user.isSuccess, isLoginPage])
  const notice = loc.notice
  useEffect(() => {
    if (!viewer || !session || !notice) return
    let active = true
    const markOpened = () => {
      if (new URLSearchParams(window.location.search).get('notice') !== notice)
        return
      void markNotificationsRead(session, notice)
        .then(() => {
          if (!active) return
          const url = new URL(window.location.href)
          if (url.searchParams.get('notice') === notice) {
            url.searchParams.delete('notice')
            void navigateTo(url.pathname + url.search + url.hash, 'replace')
          }
          void client.invalidateQueries({
            queryKey: ['notifications', session.deviceId, viewer],
          })
        })
        .catch(() => {})
    }
    markOpened()
    window.addEventListener('online', markOpened)
    return () => {
      active = false
      window.removeEventListener('online', markOpened)
    }
  }, [client, session, viewer, notice])
  useEffect(() => {
    if (!session || !sessionRejected || isSigningOut) return
    const remaining = clearSession(session)
    // oxlint-disable-next-line react/set-state-in-effect
    setSession(remaining)
    if (remaining) return
    void releaseDeviceNotifications(session, user.data?.id).catch(() => {})
    setLoginNotice('Ta session a expiré. Reconnecte-toi.')
  }, [
    session,
    sessionRejected,
    isSigningOut,
    user.data?.id,
    setSession,
    setLoginNotice,
  ])

  async function signIn(username: string, password: string) {
    const result = await signInPassword(username, password)
    if (result.status === 'authenticated') {
      writeSession(result.session)
      setSession(result.session)
      setLoginNotice(undefined)
      await navigateTo(isPrivatePage ? loc.href : '/app', 'replace')
    } else {
      setLoginNotice(undefined)
      throw new Error(statusNotice(result.status))
    }
  }

  async function signOut() {
    if (!session) return

    setIsSigningOut(true)
    setSession(clearSession(session))
    try {
      await releaseDeviceNotifications(session, user.data?.id).catch(() => {})
      await endJellyfinSession(jellyfinUrl, session)
    } catch (error) {
      if (!isJellyfinAccessDenied(error)) {
        setLoginNotice(
          'Déconnexion locale effectuée. Le serveur n’a pas confirmé la fermeture de la session.',
        )
      }
    } finally {
      setIsSigningOut(false)
    }
  }

  if ((!isPrivatePage && !isUnknownPage) || !session)
    return (
      <LandingPage
        items={showcase.data?.items ?? []}
        catalogueState={
          showcase.isPending ? 'loading' : showcase.isError ? 'error' : 'ready'
        }
        options={options.data}
        notice={loginNotice ? localizeText(t, loginNotice) : undefined}
        completingGoogle={isCompletingGoogle}
        authenticated={Boolean(session && user.isSuccess)}
        initialAuth={
          isPrivatePage || (isLoginPage && !session) ? 'login' : null
        }
        onAuthClose={() => {
          if (isLoginPage) void navigateTo('/', 'replace')
        }}
        onSignIn={signIn}
      />
    )

  const opening =
    isLibraryPage && route.play ? (
      <PlaybackRouteStatus
        openedAt={route.openedAt}
        onRestartOpening={route.restartOpening}
        onRetry={
          user.isPending
            ? () =>
                void client.resetQueries({
                  queryKey: ['jellyfin', 'current-user', session.deviceId],
                  exact: true,
                })
            : undefined
        }
        onClose={() => navigateApp({ play: undefined }, 'replace')}
        failure={
          user.isError && !sessionRejected
            ? {
                message: t(
                  'Impossible de vérifier la session auprès du serveur.',
                ),
                retry: () => void user.refetch(),
              }
            : undefined
        }
      />
    ) : (
      <main className="member-shell member-opening flex min-h-dvh flex-col items-center justify-center gap-6 bg-background text-sm text-muted-foreground">
        <Wordmark />
        <p role="status">{t('Ouverture de votre bibliothèque…')}</p>
      </main>
    )

  if (user.isSuccess && (!isAdminPage || user.data.isAdministrator)) {
    const inPlaybackOnly = isLibraryPage && Boolean(route.play)
    return (
      <AuthenticatedMemberScope
        session={session}
        user={user.data}
        inPlaybackOnly={inPlaybackOnly}
        isSigningOut={isSigningOut}
        onSignOut={() => void signOut()}
      >
        <Suspense fallback={opening}>
          {isUnknownPage ? (
            <MemberPageShell variant="page" backHref="/app">
              <div className="py-12">
                <EmptyState
                  headingAs="h1"
                  icon={<Compass size={32} />}
                  title={t('Page introuvable.')}
                  description={t(
                    'La page demandée n’existe pas ou a été déplacée.',
                  )}
                  action={
                    <Button asChild variant="primary">
                      <AppLink href="/app">{t('Retour au catalogue')}</AppLink>
                    </Button>
                  }
                />
              </div>
            </MemberPageShell>
          ) : isAdminPage ? (
            <AdminDashboard key={session.deviceId} session={session} />
          ) : isNotificationsPage ? (
            <NotificationsPage session={session} userId={user.data.id} />
          ) : isRequestsPage ? (
            <RequestsPage session={session} />
          ) : isProfilePage ? (
            <ProfileScreen
              session={session}
              onSignOut={() => void signOut()}
              signingOut={isSigningOut}
            />
          ) : (
            <HomeScreen
              routeOpenedAt={route.openedAt}
              key={session.deviceId}
              session={session}
              user={user.data}
              skipInitialIntro={seenHomeIntro}
              onIntroSeen={markHomeIntroSeen}
              onSignOut={() => void signOut()}
              signingOut={isSigningOut}
            />
          )}
        </Suspense>
      </AuthenticatedMemberScope>
    )
  }

  if (user.isPending || (isLibraryPage && route.play)) return opening

  return (
    <main className="member-shell mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center gap-6 px-6 py-10 sm:px-10">
      <h1 className="mb-4">
        <Wordmark />
      </h1>

      {session ? (
        <GlassPanel aria-labelledby="session-heading">
          <h2 id="session-heading" className="text-2xl font-medium">
            {t('Compte HollyFilms')}
          </h2>
          <div role="status" className="mt-3 text-sm text-muted-foreground">
            {(user.isPending || sessionRejected) && (
              <p>{t('Vérification de la session…')}</p>
            )}
            {user.isSuccess && (
              <p>
                {t('Connecté en tant que')} <strong>{user.data.name}</strong>.
              </p>
            )}
          </div>
          {user.isError && !sessionRejected && (
            <AlertBanner
              tone="error"
              className="mt-3"
              title={t('Impossible de vérifier la session auprès du serveur.')}
            />
          )}
          {isAdminPage && user.isSuccess && !user.data.isAdministrator && (
            <AlertBanner
              tone="error"
              className="mt-3"
              title={t('Un compte administrateur est requis.')}
            />
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {user.data?.isAdministrator && (
              <Button asChild variant="secondary">
                <AppLink href="/admin">{t('Administration')}</AppLink>
              </Button>
            )}
            {isAdminPage && user.isSuccess && !user.data.isAdministrator && (
              <Button asChild variant="secondary">
                <AppLink href="/app">{t('Retour au compte')}</AppLink>
              </Button>
            )}
            {user.isError && !sessionRejected && (
              <Button
                variant="primary"
                onClick={() => void user.refetch()}
                disabled={user.isFetching || isSigningOut}
              >
                {t('Réessayer')}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => void signOut()}
              disabled={isSigningOut}
            >
              {isSigningOut ? t('Déconnexion…') : t('Se déconnecter')}
            </Button>
          </div>
        </GlassPanel>
      ) : isCompletingGoogle ? (
        <AlertBanner
          tone="info"
          role="status"
          title={t('Connexion Google en cours…')}
        />
      ) : (
        <LoginForm
          notice={loginNotice ? localizeText(t, loginNotice) : undefined}
          options={options.data}
          onSignIn={signIn}
        />
      )}

      <JellyfinStatus />
    </main>
  )
}
