import { useI18n } from './i18n/I18nProvider.tsx'
import { LazyTooltip } from './ui/LazyTooltip.tsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CatalogueGallery } from './ui/CatalogueGallery.tsx'
import {
  ArrowRight,
  ArrowUpRight,
  Captions,
  Film,
  ListVideo,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { AuthOptions } from '@hollyfilms/shared/accounts'
import type { ShowcaseItem } from '@hollyfilms/shared/showcase'
import { LoginForm } from './LoginForm.tsx'
import { rememberAppReturn } from './use-app-route.ts'
import googleLogo from './assets/logos/google-gradient-96.png'
import { LanguageSelect } from './ui/LanguageSelect.tsx'
import { AppLink } from './ui/AppLink.tsx'
import { Wordmark } from './ui/Wordmark.tsx'
import { ProjectorBackdrop } from './ui/ProjectorBackdrop.tsx'
import { useLandingMotion } from './use-landing-motion.ts'
import { useModalPresence } from './ui/use-modal-presence.ts'
import { duration, ease, scale, distance } from './motion/tokens.ts'
import {
  RotatingText,
  ShinyText,
  BlurText,
} from './components/reactbits/Effects.tsx'
import { MotionEnvironment } from './components/reactbits/MotionEnvironment.tsx'
import './landing.css'

const features = [
  {
    icon: RotateCcw,
    title: 'Reprenez où vous en étiez.',
    detail: 'Votre progression de lecture est enregistrée.',
    label: 'Reprise de lecture',
  },
  {
    icon: Captions,
    title: 'VO, VF. À vous de choisir.',
    detail: 'Pistes audio et sous-titres disponibles dans vos fichiers.',
    label: 'Audio & sous-titres',
  },
  {
    icon: ListVideo,
    title: 'Gardez le fil de vos séries.',
    detail: 'Épisodes vus et prochains épisodes au même endroit.',
    label: 'Suivi des épisodes',
  },
  {
    icon: Film,
    title: 'Toute votre bibliothèque.',
    detail: 'Films et séries réunis, organisés et accessibles.',
    label: 'Films & séries',
  },
] as const

type Props = {
  items: ShowcaseItem[]
  catalogueState: 'loading' | 'ready' | 'error'
  options?: AuthOptions
  notice?: string
  completingGoogle?: boolean
  authenticated?: boolean
  initialAuth?: 'login' | null
  onAuthClose?: () => void
  onSignIn: (username: string, password: string) => Promise<void>
}

export function LandingPage({
  items,
  catalogueState,
  options,
  notice,
  completingGoogle,
  authenticated,
  initialAuth = null,
  onAuthClose,
  onSignIn,
}: Props) {
  const { t } = useI18n()
  const [paused, setPaused] = useState(false)
  const [auth, setAuth] = useState<'login' | 'register' | null>(
    notice || completingGoogle ? 'login' : initialAuth,
  )
  const [previousNotice, setPreviousNotice] = useState(notice)
  const [previousInitialAuth, setPreviousInitialAuth] = useState(initialAuth)
  const { scope, stopped, reduced } = useLandingMotion(paused, Boolean(auth))
  const [featureIndex, setFeatureIndex] = useState(0)
  if (notice !== previousNotice) {
    setPreviousNotice(notice)
    if (notice) setAuth('login')
  }
  if (initialAuth !== previousInitialAuth) {
    setPreviousInitialAuth(initialAuth)
    setAuth(notice || completingGoogle ? 'login' : initialAuth)
  }

  return (
    <MotionEnvironment paused={paused}>
      <div ref={scope} className="showcase" data-still={stopped}>
        <MotionEnvironment paused={Boolean(auth)}>
          <a className="skip-link" href="#main">
            {t('Aller au contenu')}
          </a>
          <div className="cinema-atmosphere" aria-hidden="true">
            <ProjectorBackdrop paused={stopped} enabled={!reduced} />
          </div>

          <header className="showcase-nav">
            <AppLink
              href="/"
              className="showcase-logo"
              aria-label={t('HollyFilms, accueil')}
            >
              <Wordmark compact />
            </AppLink>
            <div className="showcase-nav-actions">
              <LanguageSelect compact />
              {authenticated ? (
                <AppLink className="nav-signin glass-control" href="/app">
                  {t('Ma bibliothèque')} <ArrowUpRight size={16} />
                </AppLink>
              ) : (
                <button
                  className="nav-signin glass-control"
                  onClick={() => setAuth('login')}
                >
                  {t('Se connecter')} <ArrowRight size={16} />
                </button>
              )}
            </div>
          </header>

          <main id="main" className="cinema-stage" tabIndex={-1}>
            <section className="hero-copy" aria-labelledby="hero-title">
              <p className="eyebrow">
                <span className="eyebrow-line" />{' '}
                {t('VOTRE BIBLIOTHÈQUE, AU MÊME ENDROIT.')}
              </p>
              <h1
                id="hero-title"
                aria-label={t('HollyFilms 3.0 — Films et séries')}
              >
                <span className="title-mask">
                  <span className="title-line title-brand font-logo">
                    HollyFilms{' '}
                    <span className="release-version">
                      <ShinyText>3.0</ShinyText>
                    </span>
                  </span>
                </span>
                <span className="title-mask">
                  <span className="title-line title-accent">
                    <BlurText
                      text={t('Films & séries.')}
                      delay={duration.stagger * 2}
                    />
                  </span>
                </span>
              </h1>
              <div
                className="feature-reel"
                aria-label={t('Fonctionnalités HollyFilms')}
              >
                <div aria-hidden="true">
                  <RotatingText
                    index={featureIndex}
                    items={features.map(({ icon: Icon, title, detail }) => (
                      <div className="feature-slide" key={title}>
                        <span className="feature-symbol">
                          <Icon size={21} />
                        </span>
                        <div>
                          <p className="feature-title">{t(title)}</p>
                          <p className="feature-detail">{t(detail)}</p>
                        </div>
                      </div>
                    ))}
                  />
                </div>
                <ul className="sr-only">
                  {features.map(({ title, detail }) => (
                    <li key={title}>
                      {t(title)} {t(detail)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="feature-progress" aria-hidden="true">
                {features.map(({ label }, index) => (
                  <FeatureProgress
                    key={label}
                    index={index}
                    activeIndex={featureIndex}
                    stopped={stopped}
                    reduced={reduced}
                    onComplete={() =>
                      setFeatureIndex(
                        (current) => (current + 1) % features.length,
                      )
                    }
                  />
                ))}
              </div>
              <div className="hero-actions">
                {authenticated ? (
                  <AppLink className="cinema-cta" href="/app">
                    {t('Ouvrir HollyFilms')} <ArrowUpRight size={18} />
                  </AppLink>
                ) : (
                  <>
                    <button
                      className="cinema-cta"
                      onClick={() => setAuth('register')}
                    >
                      {t('Créer un compte')} <ArrowRight size={18} />
                    </button>
                    {options?.googleStartUrl && (
                      <a
                        className="google-entry glass-control"
                        href={options.googleStartUrl}
                        onClick={() => rememberAppReturn()}
                      >
                        <img
                          src={googleLogo}
                          alt=""
                          width={18}
                          height={18}
                          className="shrink-0"
                        />
                        {t('Continuer avec Google')}
                      </a>
                    )}
                  </>
                )}
              </div>
              <p className="access-note">
                <ShieldCheck size={14} />{' '}
                {t('Accès après approbation d’un administrateur.')}
              </p>
            </section>

            <section
              className="catalogue-stage"
              aria-labelledby="catalogue-heading"
            >
              <div className="catalogue-label glass-control">
                <span className="live-dot" />
                <h2 id="catalogue-heading">{t('Au catalogue')}</h2>
                <span className="catalogue-label-detail">
                  {t('FILMS & SÉRIES')}
                </span>
              </div>
              <CatalogueGallery
                items={items}
                stopped={stopped}
                state={catalogueState}
              />
              <div className="catalogue-note">
                <span className="catalogue-note-line" />
                <span>{t('Aperçu du catalogue')}</span>
                <span className="catalogue-note-line" />
              </div>
            </section>
          </main>

          <footer className="showcase-footer">
            <span className="footer-access">
              <ShieldCheck size={13} /> {t('Lecture réservée aux membres')}
            </span>
            <button
              className="animation-toggle"
              onClick={() => setPaused(!paused)}
              aria-pressed={paused}
              aria-label={
                paused
                  ? t('Reprendre les animations')
                  : t('Mettre les animations en pause')
              }
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              <span>{paused ? t('Reprendre') : t('Pause')}</span>
            </button>
          </footer>
        </MotionEnvironment>

        <AnimatePresence>
          {auth && (
            <AuthDialog
              key={auth}
              still={reduced || paused}
              onClose={() => {
                setAuth(null)
                onAuthClose?.()
              }}
            >
              {completingGoogle ? (
                <p role="status" className="p-10">
                  {t('Connexion Google en cours…')}
                </p>
              ) : (
                <LoginForm
                  key={auth}
                  initialMode={auth}
                  animationsPaused={paused}
                  notice={notice}
                  options={options}
                  onSignIn={onSignIn}
                />
              )}
            </AuthDialog>
          )}
        </AnimatePresence>
      </div>
    </MotionEnvironment>
  )
}

function AuthDialog({
  still,
  onClose,
  children,
}: {
  still: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const { dialog, surface, present } = useModalPresence()
  const pressedBackdrop = useRef(false)
  return (
    <motion.dialog
      ref={dialog}
      className="auth-dialog"
      aria-label={t('Connexion et inscription à HollyFilms')}
      inert={!present}
      aria-hidden={!present}
      data-exiting={!present || undefined}
      initial={still ? false : { opacity: 0.25 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        transition: { duration: still ? 0 : duration.micro, ease: ease.in },
      }}
      transition={{ duration: still ? 0 : duration.micro }}
      onPointerDown={(event) => {
        pressedBackdrop.current =
          event.button === 0 && event.target === event.currentTarget
      }}
      onPointerCancel={() => {
        pressedBackdrop.current = false
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget)
          onClose()
        pressedBackdrop.current = false
      }}
      onCancel={(event) => {
        if (event.defaultPrevented) return
        event.preventDefault()
        onClose()
      }}
    >
      <motion.section
        ref={surface}
        className="auth-surface glass-panel"
        initial={still ? false : { scale: scale.pressed, y: distance.panel }}
        animate={{ scale: 1, y: 0 }}
        exit={
          still
            ? {}
            : {
                scale: scale.pressed,
                y: distance.panel,
                transition: { duration: duration.micro, ease: ease.in },
              }
        }
        transition={{ duration: still ? 0 : duration.panel, ease: ease.out }}
      >
        <LazyTooltip>
          <button
            className="close-dialog"
            aria-label={t('Fermer')}
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </LazyTooltip>
        {children}
      </motion.section>
    </motion.dialog>
  )
}

function FeatureProgress({
  index,
  activeIndex,
  stopped,
  reduced,
  onComplete,
}: {
  index: number
  activeIndex: number
  stopped: boolean
  reduced: boolean
  onComplete: () => void
}) {
  const barRef = useRef<HTMLSpanElement>(null)
  const animRef = useRef<Animation | null>(null)
  const stoppedRef = useRef(stopped)
  const onCompleteRef = useRef(onComplete)
  const isActive = index === activeIndex
  const isCompleted = index < activeIndex

  useEffect(() => {
    stoppedRef.current = stopped
    onCompleteRef.current = onComplete
  })

  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    if (reduced || !isActive) {
      bar.style.transform =
        isCompleted || (reduced && isActive) ? 'scaleX(1)' : 'scaleX(0)'
      return
    }
    bar.style.removeProperty('transform')
    if (typeof bar.animate !== 'function') {
      bar.style.transform = 'scaleX(1)'
      return
    }
    const anim = bar.animate(
      [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: 6000, easing: 'linear', fill: 'forwards' },
    )
    animRef.current = anim
    if (stoppedRef.current) anim.pause()
    let cancelled = false
    void anim.finished.then(
      () => {
        if (!cancelled) onCompleteRef.current()
      },
      () => {},
    )
    return () => {
      cancelled = true
      anim.cancel()
      if (animRef.current === anim) animRef.current = null
    }
  }, [isActive, isCompleted, reduced])

  useEffect(() => {
    const anim = animRef.current
    if (!anim || !isActive || reduced) return
    if (stopped) anim.pause()
    else anim.play()
  }, [stopped, isActive, reduced])

  return (
    <span>
      <span ref={barRef} className="feature-progress-fill" />
    </span>
  )
}
