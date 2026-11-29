import type { ComponentPropsWithRef } from 'react'
import { cn } from '../lib/utils.ts'

export type TextInputProps = ComponentPropsWithRef<'input'>

export function TextInput({ className, ...props }: TextInputProps) {
  return (
    <input
      {...props}
      className={cn(
        'glass-input min-h-11 w-full rounded-lg border border-input bg-background/85 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
        className,
      )}
    />
  )
}
