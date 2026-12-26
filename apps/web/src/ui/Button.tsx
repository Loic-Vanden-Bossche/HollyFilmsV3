import {
  isValidElement,
  type ComponentPropsWithRef,
  type ReactElement,
} from 'react'
import { useRender } from '@base-ui/react/use-render'
import { cn } from '../lib/utils.ts'

export type ButtonVariant =
  'primary' | 'secondary' | 'ghost' | 'destructive' | 'link'

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

const variants: Record<ButtonVariant, string> = {
  primary:
    'rounded-control bg-primary [background-image:linear-gradient(105deg_in_oklab,var(--hf-brand-start),var(--hf-brand-end))] font-semibold text-primary-foreground shadow-glass-control enabled:hover:brightness-110 forced-colors:border forced-colors:border-[ButtonBorder]',
  secondary:
    'glass-control rounded-control font-medium text-foreground forced-colors:border forced-colors:border-[ButtonBorder]',
  ghost:
    'rounded-control border border-transparent bg-transparent font-medium text-foreground hover:bg-glass-control hover:border-glass-edge forced-colors:border forced-colors:border-[ButtonBorder]',
  destructive:
    'rounded-control border border-destructive/40 bg-destructive/15 font-semibold text-destructive hover:bg-destructive/25 hover:border-destructive/60 forced-colors:border forced-colors:border-[ButtonBorder]',
  link: 'text-link underline underline-offset-4 hover:text-accent-foreground',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 max-[740px]:min-h-11 max-[740px]:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 px-3.5 py-1.5 text-xs gap-1.5',
  md: 'min-h-11 px-5 py-2.5 text-sm gap-2',
  lg: 'min-h-12 px-7 py-3 text-base gap-2.5',
  icon: 'size-11 p-0 inline-grid place-items-center',
}

const linkSizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 max-[740px]:min-h-11 max-[740px]:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 text-xs gap-1.5',
  md: 'min-h-11 text-sm gap-2',
  lg: 'min-h-12 text-base gap-2.5',
  icon: 'size-11 p-0 inline-grid place-items-center',
}

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  asChild?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  asChild = false,
  type = 'button',
  className,
  children,
  ref,
  ...props
}: ButtonProps) {
  const render =
    asChild && isValidElement(children) ? (children as ReactElement) : undefined

  const sizeClasses = variant === 'link' ? linkSizes[size] : sizes[size]
  const classes = cn(
    'holly-button inline-flex items-center justify-center cursor-pointer disabled:cursor-wait disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    variants[variant],
    sizeClasses,
    className,
  )

  return useRender({
    defaultTagName: 'button',
    render,
    ref,
    props: {
      ...props,
      ...(render ? {} : { type, children }),
      className: classes,
    },
  })
}
