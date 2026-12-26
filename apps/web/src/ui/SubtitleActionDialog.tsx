import { useId, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Captions, Download, Send, X } from 'lucide-react'
import type { SubtitleRequestStatus } from '@hollyfilms/shared/subtitles'
import { useI18n } from '../i18n/I18nProvider.tsx'
import { usePerformanceReducedMotion } from '../performance/PerformanceProvider.tsx'
import { subtitleStatuses } from '../subtitle-status.ts'
import { useModalPresence } from './use-modal-presence.ts'
import { duration, ease } from '../motion/tokens.ts'
import { languageFlag } from './language-flags.ts'
import { Button } from './Button.tsx'
import { SubtitleFeedback } from './SubtitleFeedback.tsx'
import '../requests.css'

const fallbackFocus = (opener: HTMLElement) =>
  opener
    .closest('.subtitle-panel, .subtitle-requests')
    ?.querySelector<HTMLElement>(
      '.subtitle-history, .subtitle-action:not(:disabled), .request-link',
    ) ?? null

export function SubtitleActionDialog({
  action,
  version,
  language,
  languageLabel,
  fileName,
  approval = false,
  pending = false,
  result,
  error,
  onConfirm,
  onClose,
}: {
  action: 'request' | 'download' | 'reject'
  version: string
  language: string
  languageLabel: string
  fileName?: string
  approval?: boolean
  pending?: boolean
  result?: SubtitleRequestStatus
  error?: string
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const reduced = usePerformanceReducedMotion()
  const id = useId()
  const { dialog, surface, present } = useModalPresence(fallbackFocus)
  const outside = useRef(false)
  const busy = pending && !result
  const flag = languageFlag(language)
  const confirmLabel =
    action === 'request'
      ? t('Confirmer la demande')
      : action === 'reject'
        ? t('Confirmer le refus')
        : approval
          ? t('Approuver et télécharger')
          : t('Confirmer le téléchargement')
  return (
    <motion.dialog
      ref={dialog}
      className="media-request-dialog subtitle-action-dialog"
      inert={!present}
      data-exiting={!present || undefined}
      aria-labelledby={`${id}-action ${id}`}
      aria-describedby={`${id}-version ${id}-phase`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : duration.micro }}
      onCancel={(event) => {
        if (event.defaultPrevented) return
        event.preventDefault()
        event.stopPropagation()
        if (!busy) onClose()
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return
        // Arrow/space shortcuts belong to this dialog, never to the video underneath.
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          if (!busy) onClose()
        }
      }}
      onPointerDownCapture={(event) => {
        outside.current = event.target === event.currentTarget
      }}
      onPointerCancel={() => {
        outside.current = false
      }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget && !busy)
          onClose()
        outside.current = false
      }}
    >
      <motion.section
        ref={surface}
        className="media-request-surface subtitle-action-surface"
        layout={reduced || !present ? false : 'size'}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: reduced ? 0 : 10 }}
        transition={{
          duration: reduced ? 0 : duration.panel,
          ease: ease.out,
        }}
      >
        <Button
          variant="ghost"
          size="icon"
          className="media-request-close"
          aria-label={t('Fermer la confirmation')}
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </Button>
        <div className="subtitle-dialog-header">
          <span>
            <Captions size={25} />
          </span>
          <div>
            <p id={id + '-action'}>{t('Sous-titres externes')}</p>
            <h2 id={id}>{languageLabel}</h2>
          </div>
          {flag && <img src={flag} alt="" width={32} height={24} />}
        </div>
        <div className="subtitle-dialog-version" id={id + '-version'}>
          <span>{t('Version du média')}</span>
          <strong>{version}</strong>
          {fileName && <p>{fileName}</p>}
        </div>
        <div className="subtitle-action-phase" id={id + '-phase'}>
          <AnimatePresence initial={false} mode="wait">
            <motion.div
              key={result ? 'result' : busy ? 'pending' : 'confirm'}
              initial={{ opacity: 0, y: reduced ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0 : duration.micro }}
            >
              {result ? (
                <SubtitleFeedback
                  tone={
                    result === 'DOWNLOADING'
                      ? 'loading'
                      : result === 'DOWNLOADED'
                        ? 'success'
                        : result === 'FAILED'
                          ? 'error'
                          : 'neutral'
                  }
                  title={t(subtitleStatuses[result])}
                  description={
                    result === 'DOWNLOADING'
                      ? t(
                          'Le téléchargement est envoyé. Vérification de son apparition dans la bibliothèque…',
                        )
                      : result === 'PENDING'
                        ? t(
                            'Un administrateur choisira et téléchargera le sous-titre demandé.',
                          )
                        : result === 'DOWNLOADED'
                          ? t(
                              'Le sous-titre est disponible dans cette version du média.',
                            )
                          : undefined
                  }
                />
              ) : busy ? (
                <SubtitleFeedback
                  title={
                    action === 'download'
                      ? t('Téléchargement…')
                      : action === 'request'
                        ? t('Envoi…')
                        : t('Traitement en cours…')
                  }
                  description={
                    action === 'download'
                      ? t(
                          'Installation puis vérification de la piste dans votre bibliothèque.',
                        )
                      : undefined
                  }
                />
              ) : (
                <p className="subtitle-dialog-question">
                  {action === 'request'
                    ? t('Demander des sous-titres dans cette langue\u00A0?')
                    : action === 'reject'
                      ? t('Refuser cette demande\u00A0?')
                      : t('Installer ce sous-titre pour cette version\u00A0?')}
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <AnimatePresence initial={false}>
          {error && <SubtitleFeedback key="error" title={error} tone="error" />}
        </AnimatePresence>
        <div className="media-request-actions">
          {result ? (
            <Button autoFocus variant="secondary" onClick={onClose}>
              {t('Fermer')}
            </Button>
          ) : (
            <>
              <Button
                variant={action === 'reject' ? 'destructive' : 'primary'}
                disabled={busy}
                onClick={onConfirm}
              >
                {action === 'download' ? (
                  <Download size={16} aria-hidden="true" />
                ) : action === 'request' ? (
                  <Send size={16} aria-hidden="true" />
                ) : (
                  <X size={16} aria-hidden="true" />
                )}
                {confirmLabel}
              </Button>
              <Button
                autoFocus
                variant="secondary"
                disabled={busy}
                onClick={onClose}
              >
                {t('Annuler')}
              </Button>
            </>
          )}
        </div>
      </motion.section>
    </motion.dialog>
  )
}
