import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type ComponentProps,
} from 'react'
import { Select as Primitive } from '@base-ui/react/select'
import { Combobox } from '@base-ui/react/combobox'
import { Check, ChevronDown, Search } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider.tsx'
import './anchored-popup.css'
import './select.css'

// HollyFilms adaptation of the shadcn/Base UI Select composition.
const mobileQuery = '(hover: none), (pointer: coarse)'
const searchThreshold = 8
function subscribe(callback: () => void) {
  const query = window.matchMedia(mobileQuery)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
const getMobile = () => window.matchMedia(mobileQuery).matches
const getServerMobile = () => false

type SelectProps = {
  value?: string | number
  defaultOpen?: boolean
  onValueChange: (value: string) => void
  children: ReactNode
  disabled?: boolean
  required?: boolean
  name?: string
  id?: string
  className?: string
  optionIcon?: (value: string) => ReactNode
  'aria-label': string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function Select({
  value,
  defaultOpen = false,
  onValueChange,
  children,
  disabled,
  required,
  name,
  className = '',
  optionIcon,
  ...label
}: SelectProps) {
  const mobile = useSyncExternalStore(subscribe, getMobile, getServerMobile)
  const { t, locale } = useI18n()
  const { contains } = Combobox.useFilter({ locale })
  const [mobileQueryText, setMobileQueryText] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const restoreFocusOnClose = useRef(false)
  const [open, setOpen] = useState(Boolean(defaultOpen))
  const [container, setContainer] = useState<HTMLElement | undefined>()
  useLayoutEffect(() => {
    if (!open || container) return
    setContainer(
      (trigger.current?.closest('dialog') ??
        document.fullscreenElement ??
        trigger.current?.closest(
          'dialog, [role="dialog"], .player-viewport, .media-dialog',
        ) ??
        document.body) as HTMLElement,
    )
  }, [open, container])
  useLayoutEffect(() => {
    const prevOpen = wasOpen.current
    wasOpen.current = open
    if (!prevOpen || open || !restoreFocusOnClose.current) return
    restoreFocusOnClose.current = false
    if (
      trigger.current?.isConnected &&
      !trigger.current.closest('[inert], [aria-hidden="true"]')
    ) {
      trigger.current.focus({ preventScroll: true })
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    const closeIfInert = () => {
      if (trigger.current?.closest('[inert], [aria-hidden="true"]'))
        setOpen(false)
    }
    closeIfInert()
    const observer = new MutationObserver(closeIfInert)
    const surface = trigger.current?.closest(
      '.player-viewport, .media-dialog, .home-page, .member-shell',
    )
    if (surface)
      observer.observe(surface, {
        attributes: true,
        subtree: true,
        attributeFilter: ['inert', 'aria-hidden'],
      })
    return () => observer.disconnect()
  }, [open])
  const options = Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<ComponentProps<'option'>>(child) ||
      child.type !== 'option'
    )
      return []
    const text =
      child.props.label ?? Children.toArray(child.props.children).join('')
    return [
      {
        value: String(child.props.value ?? text),
        label: text,
        disabled: child.props.disabled,
      },
    ]
  })
  const selected = value == null ? (options[0]?.value ?? '') : String(value)
  const searchable = options.length >= searchThreshold
  const searchLabel = t('Filtrer les options de «\u00A0{field}\u00A0»', {
    field: label['aria-label'],
  })
  const searchPlaceholder = t('Rechercher une option')
  if (mobile) {
    const query = searchable ? mobileQueryText.trim() : ''
    const matches = query
      ? options.filter((option) => contains(option.label, query))
      : options
    const current = options.find((option) => option.value === selected)
    return (
      <span className={'holly-select-native ' + className}>
        <span className="holly-select-native-control">
          {optionIcon?.(selected) && (
            <span className="holly-select-native-icon" aria-hidden="true">
              {optionIcon(selected)}
            </span>
          )}
          <select
            {...label}
            name={name}
            required={required}
            disabled={disabled}
            value={selected}
            onChange={(event) => {
              setMobileQueryText('')
              onValueChange(event.target.value)
            }}
          >
            {query ? (
              <>
                {current && !matches.includes(current) && (
                  <option
                    value={current.value}
                    disabled={current.disabled}
                    hidden
                  >
                    {current.label}
                  </option>
                )}
                {matches.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                  >
                    {option.label}
                  </option>
                ))}
              </>
            ) : (
              children
            )}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </span>
        {searchable && (
          <span className="holly-select-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label={searchLabel}
              placeholder={searchPlaceholder}
              disabled={disabled}
              autoComplete="off"
              value={mobileQueryText}
              onChange={(event) => setMobileQueryText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                  event.preventDefault()
                if (event.key === 'Escape') {
                  if (event.nativeEvent.isComposing) {
                    event.stopPropagation()
                    return
                  }
                  if (mobileQueryText) {
                    event.preventDefault()
                    event.stopPropagation()
                    setMobileQueryText('')
                  }
                }
              }}
            />
          </span>
        )}
        {query && (
          <span className="holly-select-empty" role="status">
            {matches.length
              ? t('Options trouvées · {count}', { count: matches.length })
              : t('Aucun résultat')}
          </span>
        )}
      </span>
    )
  }
  const rootProps = {
    disabled,
    required,
    name,
    modal: false,
    open,
    onOpenChange: (
      next: boolean,
      details?: { reason?: string; cancel?: () => void },
    ) => {
      if (next) {
        if (trigger.current?.closest('[inert], [aria-hidden="true"]')) {
          details?.cancel?.()
          return
        }
        restoreFocusOnClose.current = false
        setContainer(
          (trigger.current?.closest('dialog') ??
            document.fullscreenElement ??
            trigger.current?.closest(
              'dialog, [role="dialog"], .player-viewport, .media-dialog',
            ) ??
            document.body) as HTMLElement,
        )
      } else {
        restoreFocusOnClose.current =
          details?.reason === 'escape-key' ||
          details?.reason === 'item-press' ||
          details?.reason === 'close-press' ||
          details?.reason === 'imperative-action'
      }
      setOpen(next)
    },
  }
  const triggerProps = {
    ...label,
    ref: trigger,
    className: 'holly-select-trigger ' + className,
  }
  const chevron = (
    <span className="holly-select-chevron" aria-hidden="true">
      <ChevronDown size={15} />
    </span>
  )
  if (searchable) {
    const current = options.find((option) => option.value === selected) ?? null
    return (
      <Combobox.Root
        {...rootProps}
        items={options}
        value={current}
        locale={locale}
        autoHighlight
        filter={(option, query) => contains(option.label, query.trim())}
        isItemEqualToValue={(option, current) => option.value === current.value}
        onValueChange={(option) => {
          if (option) onValueChange(option.value)
        }}
      >
        <Combobox.Trigger
          {...triggerProps}
          onKeyDown={(event) => {
            if (open && event.key === 'Escape') {
              if (event.nativeEvent.isComposing) {
                event.stopPropagation()
                return
              }
              restoreFocusOnClose.current = true
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
            }
          }}
        >
          {optionIcon?.(selected)}
          <span key={selected} className="holly-select-value">
            {current?.label}
          </span>
          {chevron}
        </Combobox.Trigger>
        <Combobox.Portal container={container}>
          <Combobox.Positioner
            disableAnchorTracking={!open}
            align="start"
            sideOffset={6}
            className="holly-select-positioner"
          >
            <Combobox.Popup
              aria-label={label['aria-label']}
              inert={!open}
              className="holly-select-popup holly-select-searchable"
              onKeyDown={(event) => {
                if (open && event.key === 'Escape') {
                  if (event.nativeEvent.isComposing) {
                    event.stopPropagation()
                    return
                  }
                  restoreFocusOnClose.current = true
                  event.preventDefault()
                  event.stopPropagation()
                  setOpen(false)
                }
              }}
            >
              <div className="holly-select-search">
                <Search size={15} aria-hidden="true" />
                <Combobox.Input
                  aria-label={searchLabel}
                  placeholder={searchPlaceholder}
                  autoComplete="off"
                  onKeyDown={(event) => {
                    if (open && event.key === 'Escape') {
                      if (event.nativeEvent.isComposing) {
                        event.stopPropagation()
                        return
                      }
                      restoreFocusOnClose.current = true
                      event.preventDefault()
                      event.stopPropagation()
                      setOpen(false)
                    }
                  }}
                />
              </div>
              <Combobox.Empty>
                <div className="holly-select-empty">{t('Aucun résultat')}</div>
              </Combobox.Empty>
              <Combobox.List className="holly-select-list">
                {(option: (typeof options)[number]) => (
                  <Combobox.Item
                    key={option.value}
                    value={option}
                    data-value={option.value}
                    disabled={option.disabled}
                    className="holly-select-option"
                  >
                    {optionIcon?.(option.value)}
                    <span>{option.label}</span>
                    <Combobox.ItemIndicator className="holly-select-check">
                      <Check size={15} aria-hidden="true" />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    )
  }
  return (
    <Primitive.Root
      {...rootProps}
      items={options}
      value={selected}
      onValueChange={(next) => {
        if (next != null) onValueChange(next)
      }}
    >
      <Primitive.Trigger
        {...triggerProps}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            if (event.nativeEvent.isComposing) {
              event.stopPropagation()
              return
            }
            restoreFocusOnClose.current = true
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
          }
        }}
      >
        {optionIcon?.(selected)}
        <Primitive.Value key={selected} className="holly-select-value" />
        {chevron}
      </Primitive.Trigger>
      <Primitive.Portal container={container}>
        <Primitive.Positioner
          disableAnchorTracking={!open}
          align="start"
          alignItemWithTrigger={false}
          sideOffset={6}
          className="holly-select-positioner"
        >
          <Primitive.Popup
            inert={!open}
            className="holly-select-popup"
            onKeyDown={(event) => {
              if (open && event.key === 'Escape') {
                if (event.nativeEvent.isComposing) {
                  event.stopPropagation()
                  return
                }
                restoreFocusOnClose.current = true
                event.preventDefault()
                event.stopPropagation()
                setOpen(false)
              }
            }}
          >
            <Primitive.List className="holly-select-list">
              {options.map((option) => (
                <Primitive.Item
                  key={option.value}
                  value={option.value}
                  data-value={option.value}
                  disabled={option.disabled}
                  className="holly-select-option"
                >
                  {optionIcon?.(option.value)}
                  <Primitive.ItemText>{option.label}</Primitive.ItemText>
                  <Primitive.ItemIndicator className="holly-select-check">
                    <Check size={15} aria-hidden="true" />
                  </Primitive.ItemIndicator>
                </Primitive.Item>
              ))}
            </Primitive.List>
          </Primitive.Popup>
        </Primitive.Positioner>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
