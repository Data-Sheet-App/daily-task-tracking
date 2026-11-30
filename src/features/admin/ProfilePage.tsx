import * as React from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { supabase, errorMessage } from '@/lib/supabase'
import { Badge, Card, CardHeader, PageHeader } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'

export function ProfilePage() {
  const { ctx, session, refreshContext } = useAuth()
  const [name, setName] = React.useState(ctx?.profile?.full_name ?? '')
  const [pw, setPw] = React.useState('')
  const [pw2, setPw2] = React.useState('')
  const saveName = async () => {
    const { error } = await supabase.from('user_profiles').update({ full_name: name.trim() }).eq('id', session!.user.id)
    if (error) toast.error(errorMessage(error)); else { toast.success('Profile updated'); refreshContext() }
  }
  const savePw = async () => {
    if (pw.length < 8) { toast.error('Password must be at least 8 characters.'); return }
    if (pw !== pw2) { toast.error('Passwords do not match.'); return }
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) toast.error(errorMessage(error)); else { toast.success('Password changed'); setPw(''); setPw2('') }
  }
  const emp = ctx?.employee
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="My Profile" />
      <Card>
        <CardHeader title="Account" description={session?.user.email} />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="flex items-end"><Button size="sm" onClick={() => void saveName()}>Save</Button></div>
          <div className="text-xs sm:col-span-2"><span className="text-muted-foreground">Roles: </span>{ctx?.roles.map((r) => <Badge key={r.id} color="#2563eb" className="mr-1">{r.name}</Badge>)}</div>
          {emp && <div className="text-xs sm:col-span-2 text-muted-foreground">Employee: <span className="text-foreground">{emp.employee_name} ({emp.employee_code})</span>{emp.designation && ` · ${emp.designation}`}</div>}
        </div>
      </Card>
      <Card>
        <CardHeader title="Change password" />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="New password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Confirm password"><Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          <div><Button size="sm" onClick={() => void savePw()}>Change password</Button></div>
        </div>
      </Card>
    </div>
  )
}
