import {
  Check,
  Copy,
  X,
} from 'lucide-react'
import {
  type ComponentPropsWithRef,
  type HTMLAttributes,
  type ReactNode,
  useEffect,
  useState,
} from 'react'

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/**
 * Custom editorial nib-and-spike brand emblem.
 */
export function BrandMark({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 2.5L18.5 11.2L15.4 18.5H8.6L5.5 11.2L12 2.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 2.5V12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="13.5" r="1.75" fill="#c2703d" />
      <path d="M6.5 21.5H17.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export type ButtonVariant = 'default' | 'primary' | 'ink' | 'danger' | 'ghost' | 'danger-ghost'
export type ButtonSize = 'md' | 'sm'

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({
  variant = 'default',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  const isGhost = variant === 'ghost' || variant === 'danger-ghost'
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-control font-bold transition-[transform,box-shadow,background-color] duration-100',
        'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:border-ink/30 disabled:bg-sand/40 disabled:text-ink/50 disabled:shadow-none',
        !isGhost && 'border-2 border-ink active:translate-x-[3px] active:translate-y-[3px] active:shadow-none',
        isGhost && 'border border-transparent',
        size === 'md'
          ? cn('px-4 py-2 text-[15px]', !isGhost && 'shadow-offset')
          : cn('px-3 py-1.5 text-sm', !isGhost && 'shadow-offset-sm'),
        variant === 'default' && 'bg-paper text-ink hover:bg-cream',
        variant === 'primary' && 'bg-orange text-white hover:bg-orange-deep',
        variant === 'ink' && 'bg-ink text-paper hover:bg-ink/85',
        variant === 'danger' && 'bg-red text-white hover:bg-red-deep',
        variant === 'ghost' && 'bg-transparent text-ink/70 hover:bg-cream hover:text-ink',
        variant === 'danger-ghost' && 'bg-transparent text-red-deep hover:bg-red/10',
        className,
      )}
      {...props}
    />
  )
}

export type BadgeTone = 'neutral' | 'success' | 'pending' | 'failed' | 'info' | 'purple'

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-label uppercase',
        tone === 'neutral' && 'border-sand bg-cream text-ink/70',
        tone === 'success' && 'border-green/40 bg-green/10 text-green-deep',
        tone === 'pending' && 'border-gold/50 bg-gold/15 text-gold-deep',
        tone === 'failed' && 'border-red/40 bg-red/10 text-red-deep',
        tone === 'info' && 'border-blue/40 bg-blue/10 text-blue-deep',
        tone === 'purple' && 'border-purple/40 bg-purple/10 text-purple-deep',
        className,
      )}
    >
      {children}
    </span>
  )
}

export type CardVariant = 'feature' | 'standard' | 'quiet'

export function Card({
  variant = 'quiet',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: CardVariant }) {
  return (
    <div
      className={cn(
        'rounded-card bg-paper',
        variant === 'feature' && 'border-2 border-ink p-6 shadow-offset-lg',
        variant === 'standard' && 'border-2 border-ink p-5 shadow-offset',
        variant === 'quiet' && 'border border-sand p-5',
        className,
      )}
      {...props}
    />
  )
}

export function FieldLabel({
  htmlFor,
  children,
  className,
}: {
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('mb-1.5 block text-label uppercase text-ink/70', className)}
    >
      {children}
    </label>
  )
}

export function Input({
  error,
  className,
  ...props
}: ComponentPropsWithRef<'input'> & { error?: boolean }) {
  return (
    <input
      className={cn(
        'w-full rounded-control border-2 bg-paper px-3.5 py-2 text-[15px] text-ink',
        'placeholder:text-ink/45 focus-visible:outline-[3px] focus-visible:outline-offset-2',
        'disabled:border-ink/30 disabled:bg-cream disabled:text-ink/50',
        error
          ? 'border-red focus-visible:outline-red'
          : 'border-ink focus-visible:outline-ink',
        className,
      )}
      {...props}
    />
  )
}

export function Textarea({
  error,
  className,
  ...props
}: ComponentPropsWithRef<'textarea'> & { error?: boolean }) {
  return (
    <textarea
      className={cn(
        'w-full rounded-control border-2 bg-paper px-3.5 py-2.5 text-[15px] leading-relaxed text-ink',
        'placeholder:text-ink/45 focus-visible:outline-[3px] focus-visible:outline-offset-2',
        'disabled:border-ink/30 disabled:bg-cream disabled:text-ink/50',
        error
          ? 'border-red focus-visible:outline-red'
          : 'border-ink focus-visible:outline-ink',
        className,
      )}
      {...props}
    />
  )
}

export function Select({
  className,
  ...props
}: ComponentPropsWithRef<'select'>) {
  return (
    <select
      className={cn(
        'rounded-control border-2 border-ink bg-paper px-3 py-1.5 text-sm font-medium text-ink',
        'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
        className,
      )}
      {...props}
    />
  )
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-md',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  maxWidth?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'max-h-[90vh] w-full overflow-y-auto rounded-card-lg border-2 border-ink bg-paper p-6 shadow-offset-lg',
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="modal-heading" className="text-h3 text-ink">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-ink/70">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-control p-1.5 text-ink/60 hover:bg-cream hover:text-ink focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  )
}

export function CodeBlock({
  label,
  code,
  className,
}: {
  label: string
  code: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  return (
    <div className={cn('overflow-hidden rounded-card border-2 border-ink bg-ink', className)}>
      <div className="flex items-center justify-between border-b border-cream/15 px-4 py-2">
        <span className="text-label uppercase text-cream/65">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-dot border border-cream/30 px-2.5 py-1 text-xs font-bold text-cream hover:bg-cream/10 focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2"
        >
          {copied ? <Check className="size-3.5 text-green-soft" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-cream">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        'inline-block animate-spin rounded-pill border-2 border-sand border-t-orange',
        className,
      )}
    />
  )
}

export interface ToastItem {
  id: string
  tone: 'success' | 'warning' | 'error'
  title: string
  detail?: string
  actionLabel?: string
  onAction?: () => void
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
}) {
  if (toasts.length === 0) return null
  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="rounded-card border-2 border-ink bg-paper p-3.5 shadow-offset-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span
                className={cn(
                  'mt-1.5 size-2.5 shrink-0 rounded-pill',
                  t.tone === 'success' && 'bg-green',
                  t.tone === 'warning' && 'bg-gold',
                  t.tone === 'error' && 'bg-red',
                )}
              />
              <div>
                <p className="text-sm font-bold text-ink">{t.title}</p>
                {t.detail && <p className="mt-0.5 text-xs text-ink/70">{t.detail}</p>}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {t.actionLabel && t.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    t.onAction?.()
                    onDismiss(t.id)
                  }}
                  className="cursor-pointer rounded-dot border-2 border-ink bg-cream px-2 py-0.5 text-xs font-bold text-ink hover:bg-orange hover:text-white focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
                >
                  {t.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
                className="cursor-pointer rounded-dot p-1 text-ink/50 hover:bg-cream hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
