import * as React from 'react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { Button } from './button'
import { Textarea, FieldError } from './input'

interface ConfirmOptions {
  title: string
  description?: string
  confirmText?: string
  destructive?: boolean
  /** When set, the user must enter a reason (returned from confirm) */
  reasonLabel?: string
  reasonRequired?: boolean
}

type Resolver = (value: { ok: boolean; reason: string }) => void
const ConfirmCtx = React.createContext<(o: ConfirmOptions) => Promise<{ ok: boolean; reason: string }>>(async () => ({ ok: false, reason: '' }))

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = React.useState<ConfirmOptions | null>(null)
  const [reason, setReason] = React.useState('')
  const [err, setErr] = React.useState<string | null>(null)
  const resolver = React.useRef<Resolver | null>(null)

  const confirm = React.useCallback((o: ConfirmOptions) => {
    setOpts(o); setReason(''); setErr(null)
    return new Promise<{ ok: boolean; reason: string }>((res) => { resolver.current = res })
  }, [])

  const close = (ok: boolean) => {
    if (ok && opts?.reasonLabel && opts.reasonRequired !== false && !reason.trim()) { setErr('A reason is required.'); return }
    resolver.current?.({ ok, reason: reason.trim() })
    setOpts(null)
  }

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <AlertDialog.Root open={!!opts} onOpenChange={(o) => !o && close(false)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-[70] bg-black/40" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-[70] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-card p-5 shadow-xl">
            <AlertDialog.Title className="text-base font-semibold">{opts?.title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">{opts?.description}</AlertDialog.Description>
            {opts?.reasonLabel && (
              <div className="mt-3 space-y-1">
                <label className="text-xs font-medium text-muted-foreground">{opts.reasonLabel}{opts.reasonRequired !== false && ' *'}</label>
                <Textarea autoFocus value={reason} onChange={(e) => { setReason(e.target.value); setErr(null) }} aria-invalid={!!err} />
                <FieldError message={err} />
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <AlertDialog.Cancel asChild><Button variant="outline">Cancel</Button></AlertDialog.Cancel>
              <Button variant={opts?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>{opts?.confirmText ?? 'Confirm'}</Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </ConfirmCtx.Provider>
  )
}

export function useConfirm() { return React.useContext(ConfirmCtx) }
