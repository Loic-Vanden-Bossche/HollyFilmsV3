import { useI18n } from '../i18n/I18nProvider.tsx'
import { Tooltip } from './Tooltip.tsx'
import { motion } from 'motion/react'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import { duration, ease } from '../motion/tokens.ts'
import { Cast, Users } from 'lucide-react'
import '../player.css'

export function PlayerSessionActions({
  casting,
  syncing,
  disabled,
  onCast,
  onSync,
}: {
  casting?: boolean
  syncing?: boolean
  disabled?: boolean
  onCast: (trigger: HTMLButtonElement) => void
  onSync: (trigger: HTMLButtonElement) => void
}) {
  const { t } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const castBlocked = Boolean(disabled || syncing)
  const syncBlocked = Boolean(disabled || casting)
  return (
    <motion.div
      className="player-session-actions"
      role="group"
      aria-label={t('Regarder ensemble')}
      initial={reduced ? false : { opacity: 0.7, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : duration.micro, ease: ease.out }}
    >
      <Tooltip
        content={
          syncing
            ? t('Quittez SyncPlay pour diffuser')
            : t('Chromecast et appareils')
        }
      >
        <button
          type="button"
          className="player-icon"
          aria-label={t('Chromecast et appareils')}
          data-player-menu-trigger="devices"
          aria-disabled={castBlocked || undefined}
          aria-pressed={Boolean(casting)}
          onClick={(event) => {
            if (castBlocked) return
            onCast(event.currentTarget)
          }}
        >
          <Cast />
        </button>
      </Tooltip>
      <Tooltip
        content={
          casting
            ? t('Reprenez la lecture ici pour utiliser SyncPlay')
            : t('SyncPlay · Regarder ensemble')
        }
      >
        <button
          type="button"
          className="player-icon"
          aria-label="SyncPlay"
          data-player-menu-trigger="sync"
          aria-disabled={syncBlocked || undefined}
          aria-pressed={Boolean(syncing)}
          onClick={(event) => {
            if (syncBlocked) return
            onSync(event.currentTarget)
          }}
        >
          <Users />
        </button>
      </Tooltip>
    </motion.div>
  )
}
