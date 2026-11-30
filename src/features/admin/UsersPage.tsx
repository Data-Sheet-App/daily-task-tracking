import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase, errorMessage } from '@/lib/supabase'
import { Badge, Card, Checkbox, EmptyState, PageHeader, Skeleton, Switch } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Dialog, DialogContent } from '@/components/ui/overlay'
import { CompanySelect, DepartmentSelect, EmployeeSelect, UnitSelect } from '@/features/tasks/fields'
import { useCompanies, useDepartments, useEmployees, useUnits } from '@/lib/lookups'
import { fmtDateTime } from '@/lib/format'

interface Profile { id: string; email: string; full_name: string | null; is_active: boolean; last_login_at: string | null }
interface Role { id: string; role_code: string; role_name: string }
interface Scope { company_id: string; unit_id: string | null; department_id: string | null }

async function callAdmin(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error : null
    throw new Error(msg ?? error.message)
  }
  return data as { user_id?: string }
}

export function UsersPage() {
  const qc = useQueryClient()
  const { data: emps = [] } = useEmployees()
  const { data: companies = [] } = useCompanies()
  const [editing, setEditing] = React.useState<Profile | 'new' | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const [p, r, ur, s] = await Promise.all([
        supabase.from('user_profiles').select('*').order('email'),
        supabase.from('roles').select('*').order('role_name'),
        supabase.from('user_roles').select('*'),
        supabase.from('user_access_scopes').select('*'),
      ])
      for (const x of [p, r, ur, s]) if (x.error) throw x.error
      return { profiles: p.data as Profile[], roles: r.data as Role[], userRoles: ur.data as { user_id: string; role_id: string }[], scopes: s.data as (Scope & { user_id: string })[] }
    },
  })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin-users'] }); void qc.invalidateQueries({ queryKey: ['lookup'] }) }
  const toggle = async (p: Profile) => {
    const { error } = await supabase.from('user_profiles').update({ is_active: !p.is_active }).eq('id', p.id)
    if (error) toast.error(errorMessage(error)); else { toast.success(p.is_active ? 'User deactivated' : 'User activated'); refresh() }
  }
  return (
    <div className="space-y-3">
      <PageHeader title="Users & Access" description="Accounts, roles, employee links and company/unit/department access scope" actions={<Button size="sm" onClick={() => setEditing('new')}><Plus />Add user</Button>} />
      <Card className="overflow-x-auto">
        {isLoading ? <div className="p-4"><Skeleton className="h-40" /></div> : !data?.profiles.length ? <EmptyState title="No users" /> : (
          <table className="w-full text-xs">
            <thead className="bg-muted text-left text-muted-foreground"><tr>{['User', 'Employee', 'Roles', 'Access scope', 'Last login', 'Status', ''].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>{data.profiles.map((p) => {
              const emp = emps.find((e) => e.user_id === p.id)
              const roles = data.userRoles.filter((r) => r.user_id === p.id).map((r) => data.roles.find((x) => x.id === r.role_id)?.role_name)
              const scopes = data.scopes.filter((s) => s.user_id === p.id)
              return (
                <tr key={p.id} className={`border-t ${p.is_active ? '' : 'opacity-60'}`}>
                  <td className="px-3 py-2"><div className="font-medium">{p.full_name}</div><div className="text-muted-foreground">{p.email}</div></td>
                  <td className="px-3">{emp ? `${emp.employee_name} (${emp.employee_code})` : <span className="text-muted-foreground">Not linked</span>}</td>
                  <td className="px-3"><div className="flex flex-wrap gap-1">{roles.map((r) => <Badge key={r} color="#2563eb">{r}</Badge>)}</div></td>
                  <td className="px-3">{scopes.length ? scopes.map((s, i) => <div key={i}>{companies.find((c) => c.id === s.company_id)?.company_name}{s.unit_id ? ' › unit' : ''}{s.department_id ? ' › dept' : ''}</div>) : <span className="text-muted-foreground">None</span>}</td>
                  <td className="px-3 whitespace-nowrap">{fmtDateTime(p.last_login_at) || '—'}</td>
                  <td className="px-3"><Switch checked={p.is_active} onCheckedChange={() => void toggle(p)} aria-label="Active" /></td>
                  <td className="px-2"><Button variant="ghost" size="icon-sm" onClick={() => setEditing(p)} aria-label="Edit"><Pencil /></Button></td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
      </Card>
      {editing && data && <UserDialog profile={editing === 'new' ? null : editing} roles={data.roles}
        current={editing === 'new' ? { roleIds: [], scopes: [], employeeId: '' } : {
          roleIds: data.userRoles.filter((r) => r.user_id === editing.id).map((r) => r.role_id),
          scopes: data.scopes.filter((s) => s.user_id === editing.id).map(({ company_id, unit_id, department_id }) => ({ company_id, unit_id, department_id })),
          employeeId: emps.find((e) => e.user_id === editing.id)?.id ?? '',
        }} onClose={() => setEditing(null)} onSaved={refresh} />}
    </div>
  )
}

function UserDialog({ profile, roles, current, onClose, onSaved }: { profile: Profile | null; roles: Role[]; current: { roleIds: string[]; scopes: Scope[]; employeeId: string }; onClose: () => void; onSaved: () => void }) {
  const { data: units = [] } = useUnits()
  const { data: depts = [] } = useDepartments()
  const { data: companies = [] } = useCompanies()
  const [email, setEmail] = React.useState('')
  const [name, setName] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [roleIds, setRoleIds] = React.useState<string[]>(current.roleIds)
  const [scopes, setScopes] = React.useState<Scope[]>(current.scopes)
  const [employeeId, setEmployeeId] = React.useState(current.employeeId)
  const [ns, setNs] = React.useState<Scope>({ company_id: '', unit_id: null, department_id: null })
  const [busy, setBusy] = React.useState(false)
  const [createdId, setCreatedId] = React.useState<string | null>(null)
  const save = async () => {
    if (!roleIds.length) { toast.error('Select at least one role.'); return }
    setBusy(true)
    try {
      let uid = profile?.id ?? createdId
      if (!uid) {
        if (!email.trim() || password.length < 8) throw new Error('Email and a password of at least 8 characters are required.')
        uid = (await callAdmin({ action: 'create', email, password, full_name: name })).user_id as string
        setCreatedId(uid)
      } else if (password && profile) {
        await callAdmin({ action: 'reset_password', user_id: uid, password })
      }
      const { error } = await supabase.rpc('set_user_access', { p_user_id: uid, p_role_ids: roleIds, p_scopes: scopes, p_employee_id: employeeId || null })
      if (error) throw error
      toast.success('User saved'); onSaved(); onClose()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={profile ? `Edit access · ${profile.email}` : 'Add user'} className="max-w-xl"
        footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={() => void save()}>Save</Button></>}>
        <div className="space-y-4">
          {!profile && <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          </div>}
          <Field label={profile ? 'Set new password (optional)' : 'Initial password'} required={!profile}>
            <div className="relative"><KeyRound className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="password" className="pl-8" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 8 characters" /></div>
          </Field>
          <Field label="Linked employee"><EmployeeSelect placeholder="Not linked" value={employeeId} onChange={setEmployeeId} /></Field>
          <div className="space-y-1.5"><p className="text-xs font-medium text-muted-foreground">Roles *</p>
            <div className="grid grid-cols-2 gap-2">{roles.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm"><Checkbox checked={roleIds.includes(r.id)} onCheckedChange={(c) => setRoleIds(c ? [...roleIds, r.id] : roleIds.filter((x) => x !== r.id))} />{r.role_name}</label>
            ))}</div>
          </div>
          <div className="space-y-1.5"><p className="text-xs font-medium text-muted-foreground">Access scope (company / unit / department)</p>
            {scopes.map((s, i) => (
              <div key={i} className="flex items-center justify-between rounded border px-2 py-1 text-xs">
                <span>{companies.find((c) => c.id === s.company_id)?.company_name} › {units.find((u) => u.id === s.unit_id)?.unit_name ?? 'All units'} › {depts.find((d) => d.id === s.department_id)?.department_name ?? 'All departments'}</span>
                <Button variant="ghost" size="icon-sm" onClick={() => setScopes(scopes.filter((_, j) => j !== i))} aria-label="Remove scope"><Trash2 /></Button>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <CompanySelect placeholder="Company" value={ns.company_id} onChange={(v) => setNs({ company_id: v, unit_id: null, department_id: null })} />
              <UnitSelect placeholder="All units" companyId={ns.company_id} value={ns.unit_id} onChange={(v) => setNs({ ...ns, unit_id: v || null })} />
              <DepartmentSelect placeholder="All depts" companyId={ns.company_id} unitId={ns.unit_id} value={ns.department_id} onChange={(v) => setNs({ ...ns, department_id: v || null })} />
              <Button variant="outline" size="sm" disabled={!ns.company_id} onClick={() => { setScopes([...scopes, ns]); setNs({ company_id: '', unit_id: null, department_id: null }) }}><Plus />Add scope</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
