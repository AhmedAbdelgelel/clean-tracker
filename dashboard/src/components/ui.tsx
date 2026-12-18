import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, Inbox, X } from 'lucide-react'
import { cx } from '@/lib/format'
import { useI18n } from '@/i18n'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
  danger: 'border border-line-strong bg-surface text-bad hover:bg-bad-bg',
  ghost: 'text-sub hover:bg-surface-2 hover:text-ink',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
}
export function Button({ variant = 'secondary', loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-3.5 text-[13px] font-medium transition duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100',
        VARIANT[variant],
        className,
      )}
    >
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  )
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-8 items-center justify-center rounded-md text-sub transition duration-150 ease-out hover:bg-surface-2 hover:text-ink active:scale-95 disabled:opacity-50',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('min-w-0 rounded-card border border-line bg-surface', className)}>{children}</section>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden />
}

/** Forces left-to-right rendering for codes, IDs and hashes inside RTL pages. */
export function Ltr({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span dir="ltr" title={title} className={cx('inline-block whitespace-nowrap', className)}>
      {children}
    </span>
  )
}

type Tone = 'ok' | 'due' | 'bad' | 'warn' | 'primary' | 'neutral'
const TONE: Record<Tone, string> = {
  ok: 'border-ok-line bg-ok-bg text-ok',
  due: 'border-due-line bg-due-bg text-due',
  bad: 'border-bad-line bg-bad-bg text-bad',
  warn: 'border-warn-line bg-warn-bg text-warn',
  primary: 'border-line bg-primary-soft text-primary-ink',
  neutral: 'border-line bg-surface-2 text-sub',
}
export function Pill({ tone, dot, children, className }: { tone: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium', TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

export function FloorChip({ floor }: { floor: number }) {
  const { t } = useI18n()
  return (
    <span className={cx('inline-flex whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', 'bg-surface-2 text-sub')}>
      {t('common.floor', { n: floor })}
    </span>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 ease-out disabled:opacity-50', checked ? 'bg-primary' : 'bg-line-strong')}
    >
      <span
        className={cx(
          'absolute start-0.5 top-0.5 size-4 rounded-full bg-surface transition-transform duration-150 ease-out',
          checked && 'translate-x-4 rtl:-translate-x-4',
        )}
      />
    </button>
  )
}

interface SegOption<T extends string> {
  value: T
  label: ReactNode
}
/** Segmented filter; wraps cleanly on narrow screens. */
export function Segmented<T extends string>({ options, value, onChange, ariaLabel }: { options: SegOption<T>[]; value: T; onChange: (v: T) => void; ariaLabel: string }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex max-w-full flex-wrap gap-1 rounded-control border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cx('whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150', value === o.value ? 'bg-surface text-ink ring-1 ring-line' : 'text-sub hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <AlertTriangle className="size-6 text-bad" aria-hidden />
      <p className="max-w-md text-sm text-sub">{message}</p>
      {onRetry && <Button onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  )
}

export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="text-mute" aria-hidden>
        {icon ?? <Inbox className="size-6" />}
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-sub">{hint}</p>}
    </div>
  )
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input,select,button,textarea')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus()
    }
  }, [onClose])
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx('anim-pop max-h-[90vh] w-full overflow-auto rounded-card border border-line bg-surface p-5 shadow-lg', wide ? 'max-w-2xl' : 'max-w-[420px]')}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton label={t('common.close')} onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, body, confirmLabel, danger, loading, onConfirm, onClose }: { title: string; body: string; confirmLabel: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-sub">{body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

export const inputCls =
  'h-9 w-full rounded-control border border-line-strong bg-surface px-3 text-[13.5px] text-ink transition-colors duration-150 placeholder:text-mute hover:border-mute focus:border-ink'

export function Field({ label, error, children, htmlFor }: { label: string; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-[12.5px] font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  )
}

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
      <div className="min-w-0 flex flex-col gap-0.5">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="text-[13px] text-sub">{sub}</p>}
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-2">{children}</div>
    </header>
  )
}
