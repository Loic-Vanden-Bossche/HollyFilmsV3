import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { AnimatePresence } from 'motion/react'
import { Activity } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { MotionEnvironment } from '../components/reactbits/MotionEnvironment.tsx'
import { Tooltip } from '../ui/Tooltip.tsx'
import {
  usePerformanceController,
  usePerformancePanelOpen,
} from './PerformanceProvider.tsx'

const Panel = lazy(() => import('./PerformancePanel.tsx'))
export function PerformanceMotionEnvironment({
  children,
}: {
  children: ReactNode
}) {
  const panelOpen = usePerformancePanelOpen()
  return <MotionEnvironment paused={panelOpen}>{children}</MotionEnvironment>
}
export function PerformanceDebug() {
  const controller = usePerformanceController()
  const settings = useSyncExternalStore(
    controller.subscribeSettings,
    controller.getSettings,
    controller.getSettings,
  )
  return settings.admin ? <PerformanceDebugButton /> : null
}
function PerformanceDebugButton() {
  const { t } = useI18n()
  const controller = usePerformanceController()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    controller.setPanelOpen(open)
    return () => controller.setPanelOpen(false)
  }, [controller, open])
  return (
    <>
      <Tooltip>
        <button
          type="button"
          className="performance-launch glass-control"
          aria-label={t('Débogage des performances')}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Activity size={18} />
          <span>{t('Performances')}</span>
        </button>
      </Tooltip>
      <Suspense fallback={null}>
        <AnimatePresence>
          {open && <Panel onClose={() => setOpen(false)} />}
        </AnimatePresence>
      </Suspense>
    </>
  )
}
