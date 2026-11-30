import * as React from 'react'
import { cn } from '@/lib/utils'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn('flex h-9 w-full rounded-md border border-input bg-card px-2.5 py-1 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 aria-[invalid=true]:border-destructive', className)}
    {...props}
  />
))
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }>(
  ({ className, autoGrow = true, onInput, ...props }, ref) => {
    const inner = React.useRef<HTMLTextAreaElement | null>(null)
    React.useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement)
    const grow = () => {
      const el = inner.current
      if (el && autoGrow) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px` }
    }
    React.useEffect(grow, [props.value])
    return (
      <textarea
        ref={inner}
        rows={props.rows ?? 2}
        onInput={(e) => { grow(); onInput?.(e) }}
        className={cn('flex w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none aria-[invalid=true]:border-destructive', className)}
        {...props}
      />
    )
  },
)
Textarea.displayName = 'Textarea'

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-xs font-medium text-muted-foreground', className)} {...props} />
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null
  return <p className="mt-1 text-xs text-destructive">{message}</p>
}

export function Field({ label, error, required, children, className }: { label: string; error?: string | null; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1', className)}>
      <Label>{label}{required && <span className="text-destructive"> *</span>}</Label>
      {children}
      <FieldError message={error} />
    </div>
  )
}
