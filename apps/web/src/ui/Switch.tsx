import { useId, useState, type ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import './primitives.css'

export type SwitchProps = {
  id?: string
  name?: string
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  readOnly?: boolean
  required?: boolean
  label?: ReactNode
  description?: ReactNode
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

export function Switch({
  id,
  name,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  readOnly = false,
  required = false,
  label,
  description,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
}: SwitchProps) {
  const generatedId = useId()
  const switchId = id ?? generatedId
  const labelId = `${switchId}-label`
  const descriptionId = `${switchId}-description`
  const [internalChecked, setInternalChecked] = useState(
    Boolean(defaultChecked),
  )
  const isControlled = checked !== undefined
  const isChecked = isControlled ? checked : internalChecked
  const describedBy =
    [ariaDescribedBy, description ? descriptionId : undefined]
      .filter(Boolean)
      .join(' ') || undefined

  const control = (
    <>
      <button
        type="button"
        role="switch"
        id={switchId}
        aria-checked={isChecked}
        aria-disabled={disabled || undefined}
        aria-readonly={readOnly || undefined}
        aria-required={required || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy ?? (label ? labelId : undefined)}
        aria-describedby={describedBy}
        data-checked={isChecked ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
        onClick={() => {
          if (disabled || readOnly) return
          const next = !isChecked
          if (!isControlled) setInternalChecked(next)
          onCheckedChange?.(next)
        }}
        className={cn('holly-switch', !label && !description && className)}
      >
        <span
          className="holly-switch-thumb"
          data-checked={isChecked ? '' : undefined}
          aria-hidden="true"
        />
      </button>
      {name && (
        <input
          type="hidden"
          name={name}
          value="on"
          disabled={disabled || !isChecked}
        />
      )}
    </>
  )

  if (!label && !description) return control

  return (
    <div
      className={cn(
        'holly-switch-field flex min-h-11 items-center justify-between gap-4 rounded-lg py-1.5',
        className,
      )}
    >
      <div
        className={cn(
          'holly-switch-text grid min-w-0 gap-0.5',
          disabled && 'opacity-55',
        )}
      >
        {label && (
          <label
            id={labelId}
            htmlFor={switchId}
            className={cn(
              'text-sm font-medium text-foreground',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
          >
            {label}
          </label>
        )}
        {description && (
          <span
            id={descriptionId}
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {description}
          </span>
        )}
      </div>
      {control}
    </div>
  )
}
