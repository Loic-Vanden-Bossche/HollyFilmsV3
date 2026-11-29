import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { cn } from '../lib/utils.ts'
import { Button } from './Button.tsx'
import './primitives.css'

export type AlertBannerTone = 'info' | 'success' | 'warning' | 'error'

export type AlertBannerProps = {
  tone?: AlertBannerTone
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  dismissible?: boolean
  onDismiss?: () => void
  className?: string
  role?: 'alert' | 'status'
}

const toneStyles: Record<AlertBannerTone, string> = {
  info: 'border-link/30 bg-accent/65 text-foreground',
  success: 'border-success/30 bg-success/10 text-foreground',
  warning: 'border-amber-400/35 bg-amber-500/10 text-foreground',
  error: 'border-destructive/35 bg-destructive/10 text-foreground',
}

const toneIconStyles: Record<AlertBannerTone, string> = {
  info: 'text-link',
  success: 'text-success',
  warning: 'text-amber-300',
  error: 'text-destructive',
}

const toneIcons = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: CircleAlert,
} as const

export function AlertBanner({
  tone = 'info',
  title,
  description,
  action,
  dismissible = false,
  onDismiss,
  className,
  role,
}: AlertBannerProps) {
  const { t } = useI18n()
  const Icon = toneIcons[tone]
  const resolvedRole =
    role ?? (tone === 'error' || tone === 'warning' ? 'alert' : 'status')

  return (
    <div
      role={resolvedRole}
      data-tone={tone}
      className={cn(
        'holly-alert-banner flex items-start gap-3 rounded-card border p-4 backdrop-blur-md',
        toneStyles[tone],
        className,
      )}
    >
      <Icon
        size={20}
        className={cn('mt-0.5 shrink-0', toneIconStyles[tone])}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm leading-snug font-semibold text-foreground">
          {title}
        </p>
        {description && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
        {action && <div className="pt-2">{action}</div>}
      </div>
      {dismissible && onDismiss && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Fermer')}
          onClick={onDismiss}
          className="-mt-1 -mr-1 shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X size={16} aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
