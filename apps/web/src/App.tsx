import { localizeText } from './i18n/messages-runtime.ts'
import { useI18n } from './i18n/I18nProvider.tsx'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  authOptions,
  getShowcase,
  signInPassword,
  statusNotice,
  type GoogleReturn,
} from './account-api.ts'
import { LandingPage } from './LandingPage.tsx'
import { readSession, subscribeToSession, writeSession } from './session.ts'
import { isPrivateDestination } from './app-route.ts'
import { navigateTo, takeAppReturn, useAppLocation } from './use-app-route.ts'
import { useDocumentTitle } from './use-document-title.ts'

const SessionRuntime = lazy(() => import('./SessionRuntime.tsx'))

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
      <AppContent
        generation={scope.generation}
        session={scope.session}
        setSession={setSession}
        loginNotice={loginNotice}
        setLoginNotice={setLoginNotice}
        isCompletingGoogle={isCompletingGoogle}
      />
    </QueryClientProvider>
  )
}

function AppContent({
  generation,
  session,
  setSession,
  loginNotice,
  setLoginNotice,
  isCompletingGoogle,
}: {
  generation: number
  session: JellyfinSession | null
  setSession: (session: JellyfinSession | null) => void
  loginNotice?: string
  setLoginNotice: (notice: string | undefined) => void
  isCompletingGoogle: boolean
}) {
  const loc = useAppLocation()
  const destination = loc.destination
  const isPrivatePage = isPrivateDestination(destination)
  const isLoginPage = destination.kind === 'login'
  const isUnknownPage = destination.kind === 'unknown'
  const needsRuntime =
    Boolean(session) ||
    isPrivatePage ||
    isLoginPage ||
    isUnknownPage ||
    isCompletingGoogle

  if (needsRuntime) {
    return (
      <Suspense fallback={null}>
        <SessionRuntime
          key={generation}
          session={session}
          setSession={setSession}
          loginNotice={loginNotice}
          setLoginNotice={setLoginNotice}
          isCompletingGoogle={isCompletingGoogle}
        />
      </Suspense>
    )
  }

  return (
    <PublicLandingEntry
      loginNotice={loginNotice}
      setSession={setSession}
      setLoginNotice={setLoginNotice}
    />
  )
}

function PublicLandingEntry({
  loginNotice,
  setSession,
  setLoginNotice,
}: {
  loginNotice?: string
  setSession: (session: JellyfinSession | null) => void
  setLoginNotice: (notice: string | undefined) => void
}) {
  const { t } = useI18n()
  useDocumentTitle(t('HollyFilms 3.0 — Films et séries'))
  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: ({ signal }) => authOptions(signal),
    retry: false,
  })
  const showcase = useQuery({
    queryKey: ['showcase'],
    queryFn: ({ signal }) => getShowcase(signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  })

  async function signIn(username: string, password: string) {
    const result = await signInPassword(username, password)
    if (result.status === 'authenticated') {
      writeSession(result.session)
      setSession(result.session)
      setLoginNotice(undefined)
      await navigateTo('/app', 'replace')
    } else {
      setLoginNotice(undefined)
      throw new Error(statusNotice(result.status))
    }
  }

  return (
    <LandingPage
      items={showcase.data?.items ?? []}
      catalogueState={
        showcase.isPending ? 'loading' : showcase.isError ? 'error' : 'ready'
      }
      options={options.data}
      notice={loginNotice ? localizeText(t, loginNotice) : undefined}
      onSignIn={signIn}
    />
  )
}
