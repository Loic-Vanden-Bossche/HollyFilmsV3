import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import './primitives.css'

export type EmptyStateProps = {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  headingAs?: 'h1' | 'h2' | 'h3'
  role?: 'status' | 'alert'
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  headingAs = 'h2',
  role = 'status',
  className,
}: EmptyStateProps) {
  const Heading = headingAs

  return (
    <div
      role={role}
      data-empty-state=""
      className={cn(
        'holly-empty-state flex flex-col items-center justify-center gap-3.5 rounded-card border border-border bg-card/85 px-6 py-12 text-center',
        className,
      )}
    >
      {icon && (
        <div className="text-link" aria-hidden="true">
          {icon}
        </div>
      )}
      <Heading className="text-lg font-semibold tracking-tight text-foreground">
        {title}
      </Heading>
      {description && (
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="pt-2">{action}</div>}
    </div>
  )
}
