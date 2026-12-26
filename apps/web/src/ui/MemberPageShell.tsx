import type { KeyboardEventHandler, ReactNode, Ref } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { cn } from '../lib/utils.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { AppLink } from './AppLink.tsx'
import { Button } from './Button.tsx'
import {
  useMemberShellAccount,
  type MemberShellAccount,
} from './member-shell-account.ts'
import { Wordmark } from './Wordmark.tsx'
import './member-page-shell.css'

export type MemberPageShellProps = {
  variant?: 'catalogue' | 'page'
  account?: MemberShellAccount
  nav?: ReactNode
  tools?: ReactNode
  brandAdornment?: ReactNode
  onBrandClick?: () => void
  backHref?: string | false
  backLabel?: string
  onBack?: () => void
  backdrop?: ReactNode
  skipHref?: string
  skipLabel?: string
  mainId?: string
  mainClassName?: string
  headerClassName?: string
  headerSearchOpen?: boolean
  shellClassName?: string
  shellInert?: boolean
  shellOpening?: boolean
  onShellKeyDown?: KeyboardEventHandler<HTMLDivElement>
  shellRef?: Ref<HTMLDivElement>
  mainRef?: Ref<HTMLElement>
  afterMain?: ReactNode
  children: ReactNode
}

export function MemberPageShell({
  variant = 'page',
  account,
  nav,
  tools,
  brandAdornment,
  onBrandClick,
  backHref = '/app',
  backLabel,
  onBack,
  backdrop,
  skipHref,
  skipLabel,
  mainId = 'member-main',
  mainClassName,
  headerClassName,
  headerSearchOpen = false,
  shellClassName,
  shellInert,
  shellOpening,
  onShellKeyDown,
  shellRef,
  mainRef,
  afterMain,
  children,
}: MemberPageShellProps) {
  const { t } = useI18n()
  const contextAccount = useMemberShellAccount()
  const resolvedAccount = account ?? contextAccount
  const isPage = variant === 'page'

  const headerContent = (
    <>
      <AppLink
        href="/app"
        className={isPage ? 'member-brand' : 'home-brand member-brand'}
        aria-label={t('HollyFilms, accueil')}
        onNavigate={onBrandClick}
      >
        <Wordmark compact />
        {brandAdornment}
      </AppLink>
      {nav}
      <div
        className={
          isPage ? 'member-topbar-tools' : 'home-tools member-topbar-tools'
        }
      >
        {isPage && backHref !== false && (
          <Button asChild variant="ghost" size="sm" className="member-back">
            <AppLink href={backHref} onNavigate={onBack}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>{backLabel ?? t('Retour à la bibliothèque')}</span>
            </AppLink>
          </Button>
        )}
        {tools}
        {resolvedAccount && <AccountMenu {...resolvedAccount} />}
      </div>
    </>
  )

  return (
    <div
      ref={shellRef}
      className={cn(
        'member-shell',
        isPage && 'min-h-dvh bg-background text-foreground',
        shellClassName,
      )}
      data-opening={shellOpening}
      inert={shellInert}
      onKeyDown={onShellKeyDown}
    >
      {backdrop}
      <a className="skip-link" href={skipHref ?? `#${mainId}`}>
        {skipLabel ?? t('Aller au contenu')}
      </a>
      <header
        className={cn(
          'member-topbar',
          isPage && 'member-topbar-page',
          headerClassName,
        )}
        data-search={headerSearchOpen ? 'true' : 'false'}
      >
        {isPage ? (
          <div className="member-topbar-inner mx-auto flex w-full max-w-[1232px] flex-wrap items-center gap-3 px-stage">
            {headerContent}
          </div>
        ) : (
          headerContent
        )}
      </header>
      <main
        id={mainId}
        ref={mainRef}
        tabIndex={-1}
        className={cn(
          isPage && 'mx-auto w-full max-w-[1232px] px-stage pt-6 pb-16',
          mainClassName,
        )}
      >
        {children}
      </main>
      {afterMain}
    </div>
  )
}
