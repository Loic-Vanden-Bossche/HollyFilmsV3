import { useI18n } from '../i18n/I18nProvider.tsx'
import { Tooltip } from './Tooltip.tsx'
import { AppLink } from './AppLink.tsx'
import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { duration, ease } from '../motion/tokens.ts'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import {
  ChevronDown,
  ShieldCheck,
  UserRound,
  Clapperboard,
  Bell,
  LogOut,
} from 'lucide-react'
import { ProfileAvatar } from './ProfileAvatar.tsx'
import './account-menu.css'

export function AccountMenu({
  username,
  unreadNotifications = 0,
  avatarUrl,
  isAdmin = false,
  onSignOut,
  signingOut = false,
}: {
  username: string
  unreadNotifications?: number
  avatarUrl?: string
  isAdmin?: boolean
  onSignOut?: () => void
  signingOut?: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const unreadHintId = useId()
  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div
      ref={root}
      className="account-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <Tooltip disabled={open}>
        <button
          ref={trigger}
          type="button"
          className="account-menu-trigger"
          aria-label={t('Menu du compte\u00A0: {name}', { name: username })}
          aria-describedby={unreadNotifications > 0 ? unreadHintId : undefined}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="account-menu-avatar">
            <ProfileAvatar name={username} src={avatarUrl} />
            {unreadNotifications > 0 && (
              <span className="account-unread-dot" aria-hidden="true" />
            )}
          </span>
          <ChevronDown
            size={12}
            className="account-menu-chevron"
            aria-hidden="true"
          />
        </button>
      </Tooltip>
      {unreadNotifications > 0 && (
        <span id={unreadHintId} className="sr-only">
          {t('Non lues · {count}', { count: unreadNotifications })}
        </span>
      )}
      <AnimatePresence>
        {open && (
          <AccountLinks
            id={id}
            username={username}
            isAdmin={isAdmin}
            unread={unreadNotifications}
            onClose={() => setOpen(false)}
            onSignOut={onSignOut}
            signingOut={signingOut}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function AccountLinks({
  id,
  username,
  isAdmin,
  unread,
  onClose,
  onSignOut,
  signingOut,
}: {
  id: string
  username: string
  isAdmin: boolean
  unread: number
  onClose: () => void
  onSignOut?: () => void
  signingOut?: boolean
}) {
  const { t } = useI18n()
  const present = useIsPresent()
  const reduced = usePerformanceReducedMotion()
  return (
    <motion.nav
      id={id}
      className="account-menu-panel"
      aria-label={t('Compte')}
      inert={!present}
      initial={reduced ? false : { opacity: 1, y: -8, scale: 0.955 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{
        opacity: 0,
        y: reduced ? 0 : -4,
        scale: reduced ? 1 : 0.98,
        transition: {
          duration: reduced ? 0 : duration.micro,
          ease: ease.in,
        },
      }}
      transition={{
        duration: reduced ? 0 : duration.panel,
        ease: ease.out,
      }}
    >
      <div className="account-menu-heading">
        <strong>{username}</strong>
        <span>{isAdmin ? t('Administrateur') : t('Mon compte')}</span>
      </div>
      <AppLink href="/profile" onNavigate={onClose}>
        <UserRound size={18} aria-hidden="true" />
        <span>{t('Profil')}</span>
      </AppLink>
      {isAdmin && (
        <AppLink href="/admin" onNavigate={onClose}>
          <ShieldCheck size={18} aria-hidden="true" />
          <span>{t('Administration')}</span>
        </AppLink>
      )}
      <AppLink href="/requests" onNavigate={onClose}>
        <Clapperboard size={18} aria-hidden="true" />
        <span>{t('Mes demandes')}</span>
      </AppLink>
      <AppLink href="/notifications" onNavigate={onClose}>
        <Bell size={18} aria-hidden="true" />
        <span>{t('Notifications')}</span>
        {unread > 0 && (
          <>
            <span className="sr-only">
              {t('Non lues · {count}', { count: unread })}
            </span>
            <span className="account-unread-count" aria-hidden="true">
              {unread > 99 ? '99+' : unread}
            </span>
          </>
        )}
      </AppLink>
      {onSignOut && (
        <>
          <div className="account-menu-divider" role="separator" />
          <button
            type="button"
            className="account-menu-signout"
            disabled={signingOut}
            onClick={() => {
              onClose()
              onSignOut()
            }}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>{signingOut ? t('Déconnexion…') : t('Se déconnecter')}</span>
          </button>
        </>
      )}
    </motion.nav>
  )
}
