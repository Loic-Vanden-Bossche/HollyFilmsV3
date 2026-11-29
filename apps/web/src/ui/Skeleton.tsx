import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../lib/utils.ts'
import './primitives.css'

export type SkeletonVariant = 'rect' | 'text' | 'circle' | 'poster' | 'backdrop'

export type SkeletonProps = ComponentPropsWithoutRef<'div'> & {
  variant?: SkeletonVariant
  width?: number | string
  height?: number | string
  count?: number
}

const variantClasses: Record<SkeletonVariant, string> = {
  rect: 'rounded-lg',
  text: 'h-3 w-full rounded-control',
  circle: 'rounded-control aspect-square',
  poster: 'aspect-[2/3] w-full rounded-card',
  backdrop: 'aspect-video w-full rounded-card',
}

export function Skeleton({
  variant = 'rect',
  width,
  height,
  count = 1,
  className,
  style,
  ...props
}: SkeletonProps) {
  const resolvedStyle = {
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...style,
  }

  if (count > 1) {
    return (
      <div className="grid gap-2.5" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => {
          const isTrailingText =
            variant === 'text' && width === undefined && index === count - 1
          return (
            <div
              key={index}
              {...props}
              aria-hidden="true"
              style={resolvedStyle}
              className={cn(
                'holly-skeleton',
                variantClasses[variant],
                isTrailingText && 'w-3/4',
                className,
              )}
            />
          )
        })}
      </div>
    )
  }

  return (
    <div
      {...props}
      aria-hidden="true"
      style={resolvedStyle}
      className={cn('holly-skeleton', variantClasses[variant], className)}
    />
  )
}
