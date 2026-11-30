import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase, errorMessage } from '@/lib/supabase'
import { Card, Checkbox, PageHeader, Skeleton } from '@/components/ui/misc'

interface Role { id: string; role_code: string; role_name: string; description: string | null }
interface Perm { id: string; permission_code: string; permission_name: string; description: string | null }

export function RolesPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['roles-matrix'],
    queryFn: async () => {
      const [r, p, rp] = await Promise.all([
        supabase.from('roles').select('*').order('created_at'),
        supabase.from('permissions').select('*').order('display_order'),
        supabase.from('role_permissions').select('role_id, permission_id'),
      ])
      for (const x of [r, p, rp]) if (x.error) throw x.error
      return { roles: r.data as Role[], perms: p.data as Perm[], rp: rp.data as { role_id: string; permission_id: string }[] }
    },
  })
  const toggle = async (role: Role, perm: Perm, on: boolean) => {
    if (role.role_code === 'super_admin') { toast.error('Super Admin always has all permissions.'); return }
    const res = on ? await supabase.from('role_permissions').insert({ role_id: role.id, permission_id: perm.id })
      : await supabase.from('role_permissions').delete().eq('role_id', role.id).eq('permission_id', perm.id)
    if (res.error) toast.error(errorMessage(res.error))
    else { toast.success(`${role.role_name}: ${perm.permission_name} ${on ? 'granted' : 'revoked'}`); void qc.invalidateQueries({ queryKey: ['roles-matrix'] }) }
  }
  return (
    <div className="space-y-3">
      <PageHeader title="Roles & Permissions" description="Role-based permission matrix. Data visibility is further restricted by each user's access scope." />
      <Card className="overflow-x-auto">
        {isLoading || !data ? <div className="p-4"><Skeleton className="h-64" /></div> : (
          <table className="w-full text-xs">
            <thead className="bg-muted text-muted-foreground"><tr><th className="px-3 py-2 text-left">Permission</th>{data.roles.map((r) => <th key={r.id} className="px-3 py-2 text-center">{r.role_name}</th>)}</tr></thead>
            <tbody>{data.perms.map((p) => (
              <tr key={p.id} className="border-t hover:bg-muted/40">
                <td className="px-3 py-2"><div className="font-medium">{p.permission_name}</div><div className="font-mono text-[10px] text-muted-foreground">{p.permission_code}</div></td>
                {data.roles.map((r) => {
                  const on = r.role_code === 'super_admin' || data.rp.some((x) => x.role_id === r.id && x.permission_id === p.id)
                  return <td key={r.id} className="text-center"><Checkbox checked={on} disabled={r.role_code === 'super_admin'} onCheckedChange={(c) => void toggle(r, p, !!c)} aria-label={`${r.role_name} ${p.permission_name}`} /></td>
                })}
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
