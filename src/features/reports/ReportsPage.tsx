import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '@/auth/AuthProvider'
import { supabase, errorMessage } from '@/lib/supabase'
import { Card, CardHeader, EmptyState, PageHeader, Skeleton, Tabs, TabsList, TabsTrigger } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { CompanySelect, DepartmentSelect, PrioritySelect, TaskTypeSelect, UnitSelect } from '@/features/tasks/fields'
import { exportRows } from '@/lib/excel'
import { fromLocalInput, toLocalInput } from '@/lib/format'

interface PerfRow {
  group_id: string | null; group_name: string; total: number; completed: number; pending: number; in_progress: number; pending_review: number
  overdue: number; cancelled: number; completed_on_time: number; completed_on_time_revised: number; completion_rate: number | null
  on_time_rate: number | null; on_time_rate_revised: number | null; avg_completion_delay_hours: number | null; commitment_revisions: number
}

const GROUPS = [
  { v: 'employee', l: 'Employee' }, { v: 'department', l: 'Department' }, { v: 'unit', l: 'Unit' }, { v: 'company', l: 'Company' },
  { v: 'task_type', l: 'Task type' }, { v: 'priority', l: 'Priority' }
]

const COLS: { k: keyof PerfRow; l: string; pct?: boolean }[] = [
  { k: 'total', l: 'Total' }, { k: 'completed', l: 'Completed' }, { k: 'pending', l: 'Pending' }, { k: 'in_progress', l: 'In progress' },
  { k: 'pending_review', l: 'Pending review' }, { k: 'overdue', l: 'Overdue' }, { k: 'cancelled', l: 'Cancelled' },
  { k: 'completion_rate', l: 'Completion %', pct: true }, { k: 'on_time_rate', l: 'On-time % (original)', pct: true },
  { k: 'on_time_rate_revised', l: 'On-time % (revised)', pct: true }, { k: 'avg_completion_delay_hours', l: 'Avg delay (h)' }, { k: 'commitment_revisions', l: 'Revisions' },
]

export function ReportsPage() {
  const { can } = useAuth()
  const [group, setGroup] = React.useState('employee')
  const [f, setF] = React.useState<Record<string, string | undefined>>({})
  const filters = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['report', group, filters],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('performance_report', { p_filters: filters, p_group: group })
      if (error) throw error
      return data as PerfRow[]
    },
  })
  const totals = COLS.reduce((acc, c) => { if (!c.pct && c.k !== 'avg_completion_delay_hours') acc[c.k] = data.reduce((s, r) => s + Number(r[c.k] ?? 0), 0); return acc }, {} as Record<string, number>)
  const groupLabel = GROUPS.find((g) => g.v === group)!.l

  return (
    <div className="space-y-4">
      <PageHeader title="Performance Reports" description="Completion, on-time performance and overdue analysis" actions={<>
        <Button variant="outline" size="sm" onClick={() => window.print()}><Printer />Print</Button>
        {can('data.export') && <Button variant="outline" size="sm" disabled={!data.length} onClick={() => exportRows(data, [{ header: groupLabel, value: (r) => r.group_name }, ...COLS.map((c) => ({ header: c.l, value: (r: PerfRow) => r[c.k] as number | null }))], `performance-by-${group}`, 'xlsx', 'Report')}><Download />Export</Button>}
      </>} />
      <Tabs value={group} onValueChange={setGroup} className="no-print">
        <TabsList className="flex-wrap">{GROUPS.map((g) => <TabsTrigger key={g.v} value={g.v}>{g.l}</TabsTrigger>)}</TabsList>
      </Tabs>
      <Card className="flex flex-wrap items-end gap-3 p-3 no-print">
        <div className="w-44 space-y-1"><Label>Company</Label><CompanySelect placeholder="All" value={f.company_id} onChange={(v) => setF({ ...f, company_id: v, unit_id: undefined })} /></div>
        <div className="w-40 space-y-1"><Label>Unit</Label><UnitSelect placeholder="All" companyId={f.company_id} value={f.unit_id} onChange={(v) => setF({ ...f, unit_id: v })} /></div>
        <div className="w-40 space-y-1"><Label>Department</Label><DepartmentSelect placeholder="All" companyId={f.company_id} unitId={f.unit_id} value={f.department_id} onChange={(v) => setF({ ...f, department_id: v })} /></div>
        <div className="w-40 space-y-1"><Label>Task type</Label><TaskTypeSelect placeholder="All" value={f.task_type_id} onChange={(v) => setF({ ...f, task_type_id: v })} /></div>
        <div className="w-36 space-y-1"><Label>Priority</Label><PrioritySelect placeholder="All" value={f.priority_id} onChange={(v) => setF({ ...f, priority_id: v })} /></div>
        <div className="w-48 space-y-1"><Label>Task date from</Label><Input type="datetime-local" value={toLocalInput(f.date_from)} onChange={(e) => setF({ ...f, date_from: fromLocalInput(e.target.value) ?? undefined })} /></div>
        <div className="w-48 space-y-1"><Label>Task date to</Label><Input type="datetime-local" value={toLocalInput(f.date_to)} onChange={(e) => setF({ ...f, date_to: fromLocalInput(e.target.value) ?? undefined })} /></div>
        {Object.values(f).some(Boolean) && <Button variant="ghost" size="sm" onClick={() => setF({})}>Reset</Button>}
      </Card>
      {error && <p className="text-xs text-destructive">{errorMessage(error)}</p>}
      <Card>
        <CardHeader title={`Completed vs pending vs overdue by ${groupLabel.toLowerCase()}`} />
        <div className="h-72 p-3">
          {isLoading ? <Skeleton className="h-full" /> : !data.length ? <EmptyState title="No data" /> : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.slice(0, 20)}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="group_name" fontSize={10} interval={0} angle={-20} textAnchor="end" height={55} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="completed" stackId="a" name="Completed" fill="#16a34a" /><Bar dataKey="pending" stackId="a" name="Pending" fill="#60a5fa" /><Bar dataKey="overdue" name="Overdue" fill="#dc2626" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
      <Card className="overflow-x-auto print-full">
        <table className="w-full min-w-[1000px] text-xs">
          <thead className="bg-muted text-left text-muted-foreground"><tr><th className="px-3 py-2">{groupLabel}</th>{COLS.map((c) => <th key={c.k} className="px-2 py-2 text-right">{c.l}</th>)}</tr></thead>
          <tbody>
            {isLoading ? <tr><td colSpan={COLS.length + 1} className="p-3"><Skeleton className="h-24" /></td></tr> : data.map((r) => (
              <tr key={r.group_id ?? r.group_name} className="border-t hover:bg-muted/40">
                <td className="px-3 py-1.5 font-medium">{r.group_name}</td>
                {COLS.map((c) => {
                  const v = r[c.k] as number | null
                  const tone = c.pct && v != null ? (v >= 80 ? 'text-emerald-600' : v >= 50 ? 'text-amber-600' : 'text-destructive') : c.k === 'overdue' && v ? 'text-destructive font-medium' : ''
                  return <td key={c.k} className={`px-2 py-1.5 text-right tabular-nums ${tone}`}>{v == null ? '—' : c.pct ? `${v}%` : v}</td>
                })}
              </tr>
            ))}
            {!isLoading && data.length > 0 && (
              <tr className="border-t bg-muted/60 font-semibold"><td className="px-3 py-1.5">Total</td>{COLS.map((c) => <td key={c.k} className="px-2 py-1.5 text-right">{totals[c.k] ?? ''}</td>)}</tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
