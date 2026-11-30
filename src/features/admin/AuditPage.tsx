import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Badge, Card, EmptyState, NativeSelect, PageHeader, Skeleton } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fmtDateTime } from '@/lib/format'
import { useDebounced } from '@/lib/utils'

interface Log { id: number; table_name: string; record_id: string | null; action: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; changed_fields: string[] | null; user_email: string | null; created_at: string }
const PAGE = 50
const SKIP = new Set(['updated_at', 'updated_by', 'search_text'])

export function AuditPage() {
  const [table, setTable] = React.useState('')
  const [action, setAction] = React.useState('')
  const [user, setUser] = React.useState('')
  const [page, setPage] = React.useState(0)
  const [open, setOpen] = React.useState<number | null>(null)
  const u = useDebounced(user, 300)
  const { data, isLoading } = useQuery({
    queryKey: ['audit', table, action, u, page],
    queryFn: async () => {
      let q = supabase.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
      if (table) q = q.eq('table_name', table)
      if (action) q = q.eq('action', action)
      if (u) q = q.ilike('user_email', `%${u}%`)
      const { data, error, count } = await q
      if (error) throw error
      return { rows: data as Log[], count: count ?? 0 }
    },
  })
  const tables = ['tasks', 'companies', 'units', 'departments', 'designations', 'department_unit_mappings', 'employees', 'task_types', 'priorities', 'task_statuses', 'user_profiles', 'roles', 'role_permissions', 'user_roles', 'user_access_scopes', 'application_settings']
  return (
    <div className="space-y-3">
      <PageHeader title="Audit Logs" description="Immutable record of every create, update and delete" />
      <div className="flex flex-wrap gap-2">
        <NativeSelect value={table} onChange={(e) => { setTable(e.target.value); setPage(0) }}><option value="">All tables</option>{tables.map((t) => <option key={t}>{t}</option>)}</NativeSelect>
        <NativeSelect value={action} onChange={(e) => { setAction(e.target.value); setPage(0) }}><option value="">All actions</option><option>INSERT</option><option>UPDATE</option><option>DELETE</option></NativeSelect>
        <Input className="w-64" placeholder="Filter by user email" value={user} onChange={(e) => { setUser(e.target.value); setPage(0) }} />
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? <div className="p-4"><Skeleton className="h-64" /></div> : !data?.rows.length ? <EmptyState title="No audit entries" /> : (
          <table className="w-full text-xs">
            <thead className="bg-muted text-left text-muted-foreground"><tr>{['When', 'User', 'Table', 'Action', 'Record', 'Changed fields'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>{data.rows.map((l) => (
              <React.Fragment key={l.id}>
                <tr className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setOpen(open === l.id ? null : l.id)}>
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(l.created_at)}</td>
                  <td className="px-3">{l.user_email ?? 'system'}</td>
                  <td className="px-3 font-mono">{l.table_name}</td>
                  <td className="px-3"><Badge color={l.action === 'DELETE' ? '#dc2626' : l.action === 'INSERT' ? '#16a34a' : '#2563eb'}>{l.action}</Badge></td>
                  <td className="px-3 font-mono">{String(l.new_data?.task_code ?? l.old_data?.task_code ?? l.record_id ?? '').slice(0, 20)}</td>
                  <td className="px-3">{(l.changed_fields ?? []).filter((f) => !SKIP.has(f)).join(', ')}</td>
                </tr>
                {open === l.id && (
                  <tr className="bg-muted/30"><td colSpan={6} className="px-3 py-2">
                    <table className="text-[11px]"><tbody>
                      {(l.action === 'UPDATE' ? (l.changed_fields ?? []).filter((f) => !SKIP.has(f)) : Object.keys(l.new_data ?? l.old_data ?? {})).map((k) => (
                        <tr key={k}><td className="pr-3 font-mono text-muted-foreground">{k}</td>
                          {l.action === 'UPDATE' && <td className="pr-3 text-destructive line-through">{JSON.stringify(l.old_data?.[k])}</td>}
                          <td className="text-emerald-700 dark:text-emerald-400">{JSON.stringify((l.new_data ?? l.old_data)?.[k])}</td></tr>
                      ))}
                    </tbody></table>
                  </td></tr>
                )}
              </React.Fragment>
            ))}</tbody>
          </table>
        )}
      </Card>
      <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <span>{data?.count ?? 0} entries</span>
        <Button variant="outline" size="icon-sm" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous"><ChevronLeft /></Button>
        <span>Page {page + 1}</span>
        <Button variant="outline" size="icon-sm" disabled={(page + 1) * PAGE >= (data?.count ?? 0)} onClick={() => setPage(page + 1)} aria-label="Next"><ChevronRight /></Button>
      </div>
    </div>
  )
}
