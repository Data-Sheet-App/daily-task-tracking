import * as React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2, LockKeyhole } from 'lucide-react'
import { supabase, errorMessage } from '@/lib/supabase'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'

export function LoginPage() {
  const { session } = useAuth()
  const location = useLocation()
  const [mode, setMode] = React.useState<'login' | 'reset'>('login')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [info, setInfo] = React.useState<string | null>(null)

  if (session) {
    const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'
    return <Navigate to={from} replace />
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null); setInfo(null)
    if (!email.trim()) { setError('Email is required.'); return }
    setBusy(true)
    try {
      if (mode === 'login') {
        if (!password) { setError('Password is required.'); return }
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}reset-password` })
        if (error) throw error
        setInfo('If an account exists for this email, a password reset link has been sent.')
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 p-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-7 shadow-2xl">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-white"><LockKeyhole className="size-6" /></div>
          <h1 className="text-xl font-semibold">daily-task-tracking</h1>
          <p className="text-xs text-muted-foreground">{mode === 'login' ? 'Sign in with your company account' : 'Reset your password'}</p>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" required>
            <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          {mode === 'login' && (
            <Field label="Password" required>
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">{error}</p>}
          {info && <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700">{info}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}{mode === 'login' ? 'Sign in' : 'Send reset link'}
          </Button>
          <button type="button" className="w-full text-center text-xs text-primary hover:underline cursor-pointer"
            onClick={() => { setMode(mode === 'login' ? 'reset' : 'login'); setError(null); setInfo(null) }}>
            {mode === 'login' ? 'Forgot password?' : 'Back to sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}

export function ResetPasswordPage() {
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setMsg({ ok: false, text: 'Password must be at least 8 characters.' }); return }
    if (password !== confirm) { setMsg({ ok: false, text: 'Passwords do not match.' }); return }
    const { error } = await supabase.auth.updateUser({ password })
    setMsg(error ? { ok: false, text: errorMessage(error) } : { ok: true, text: 'Password updated. You can continue to the application.' })
  }
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-7">
        <h1 className="text-lg font-semibold">Set a new password</h1>
        <Field label="New password" required><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Confirm password" required><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {msg && <p className={msg.ok ? 'text-xs text-emerald-600' : 'text-xs text-destructive'}>{msg.text}</p>}
        <Button type="submit" className="w-full">Update password</Button>
        {msg?.ok && <a href={`${import.meta.env.BASE_URL}dashboard`} className="block text-center text-xs text-primary">Go to dashboard</a>}
      </form>
    </div>
  )
}
