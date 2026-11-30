import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { supabase, errorMessage } from '@/lib/supabase'
import { Badge, Card, EmptyState, NativeSelect, PageHeader, Skeleton } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { CompanySelect, DepartmentSelect, EmployeeSelect, UnitSelect } from '@/features/tasks/fields'
import { useTaskDrawer } from '@/features/tasks/TaskDrawerContext'
import { addDays, fmtDate, fmtDateTime, startOfAppDay, getAppTimeZone } from '@/lib/format'
import { exportRows } from '@/lib/excel'
import { fromZonedTime } from 'date-fns-tz'

interface HistRow {
  task_id: string; task_code: string; task_date: string; company_name: string; unit_name: string | null; department_name: string | null; description: string
  assigned_from_name: string | null; assigned_to_name: string | null; priority_name: string | null; priority_color: string | null
  original_commitment_at: string | null; revised_commitment_at: string | null; opening_status: string | null; opening_status_color: string | null
  closing_status: string; closing_status_color: string; closing_category: string; daily_remarks: { at: string; by: string; text: string }[] | null
  updated_by_name: string | null; updated_at: string | null; is_carried_forward: boolean; is_completed_in_range: boolean; is_new_in_range: boolean
  is_overdue_at_close: boolean; activity_count: number
}

type Mode = 'day' | 'week' | 'month' | 'custom'

function rangeFor(mode: Mode, anchor: Date, custom: { from: string; to: string }): [Date, Date] {
  const day = startOfAppDay(anchor)
  if (mode === 'day') return [day, addDays(day, 1)]
  if (mode === 'week') { const dow = (new Date(day.getTime() + 6 * 3600e3).getUTCDay() + 6) % 7; const s = addDays(day, -dow); return [s, addDays(s, 7)] }
  if (mode === 'month') {
    const [y, m] = [anchor.getFullYear(), anchor.getMonth()]
    const tz = getAppTimeZone()
    const s = fromZonedTime(`${y}-${String(m + 1).padStart(2, '0')}-01T00:00:00`, tz)
    const e = fromZonedTime(`${m === 11 ? y + 1 : y}-${String(m === 11 ? 1 : m + 2).padStart(2, '0')}-01T00:00:00`, tz)
    return [s, e]
  }
  const tz = getAppTimeZone()
  const s = fromZonedTime(`${custom.from}T00:00:00`, tz), e = fromZonedTime(`${custom.to}T00:00:00`, tz)
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return [day, addDays(day, 1)]
  return [s, addDays(e, 1)]
}

export function HistoryPage() {
  const { can } = useAuth()
  const { openTask } = useTaskDrawer()
  const [mode, setMode] = React.useState<Mode>('day')
  const [anchor, setAnchor] = React.useState(new Date())
  const today = new Date().toISOString().slice(0, 10)
  const [custom, setCustom] = React.useState({ from: today, to: today })
  const [f, setF] = React.useState<Record<string, string | undefined>>({})
  const [show, setShow] = React.useState<'all' | 'carried' | 'completed' | 'new' | 'overdue'>('all')
  const [from, to] = rangeFor(mode, anchor, custom)
  const filters = Object.fromEntries(Object.entries(f).filter(([, v]) => v))

  const { data = [], isLoading, error } = useQuery({
    queryKey: ['history', from.toISOString(), to.toISOString(), filters],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('task_history_range', { p_from: from.toISOString(), p_to: to.toISOString(), p_filters: filters })
      if (error) throw error
      return data as HistRow[]
    },
  })
  const rows = data.filter((r) => show === 'all' || (show === 'carried' && r.is_carried_forward) || (show === 'completed' && r.is_completed_in_range) || (show === 'new' && r.is_new_in_range) || (show === 'overdue' && r.is_overdue_at_close))
  const step = (dir: number) => setAnchor((a) => mode === 'month' ? new Date(a.getFullYear(), a.getMonth() + dir, 15) : addDays(a, dir * (mode === 'week' ? 7 : 1)))
  const label = mode === 'day' ? fmtDate(from.toISOString()) : `${fmtDate(from.toISOString())} – ${fmtDate(addDays(to, -1).toISOString())}`
  const stats = { total: data.length, carried: data.filter((r) => r.is_carried_forward).length, completed: data.filter((r) => r.is_completed_in_range).length, created: data.filter((r) => r.is_new_in_range).length, overdue: data.filter((r) => r.is_overdue_at_close).length }

  const doExport = () => {
    try {
      exportRows(rows, [
        { header: 'Task ID', value: (r) => r.task_code }, { header: 'Task Date', value: (r) => fmtDateTime(r.task_date) },
        { header: 'Company', value: (r) => r.company_name }, { header: 'Unit', value: (r) => r.unit_name }, { header: 'Department', value: (r) => r.department_name },
        { header: 'Description', value: (r) => r.description }, { header: 'Assigned From', value: (r) => r.assigned_from_name }, { header: 'Assigned To', value: (r) => r.assigned_to_name },
        { header: 'Priority', value: (r) => r.priority_name }, { header: 'Original Commitment', value: (r) => fmtDateTime(r.original_commitment_at) },
        { header: 'Revised Commitment', value: (r) => fmtDateTime(r.revised_commitment_at) }, { header: 'Opening Status', value: (r) => r.opening_status },
        { header: 'Closing Status', value: (r) => r.closing_status }, { header: 'Carried Forward', value: (r) => (r.is_carried_forward ? 'Yes' : 'No') },
        { header: 'Remarks in Period', value: (r) => (r.daily_remarks ?? []).map((d) => `[${fmtDateTime(d.at)} ${d.by}] ${d.text}`).join('\n') },
        { header: 'Last Updated By', value: (r) => r.updated_by_name }, { header: 'Last Updated', value: (r) => fmtDateTime(r.updated_at) },
      ], `task-history-${from.toISOString().slice(0, 10)}`, 'xlsx', 'History')
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Day-to-Day History" description="Reconstructed task position, status movement and remarks for any day or period" actions={<>
        <Button variant="outline" size="sm" onClick={() => window.print()}><Printer />Print</Button>
        {can('data.export') && <Button variant="outline" size="sm" onClick={doExport}><Download />Export</Button>}
      </>} />
      <Card className="flex flex-wrap items-end gap-3 p-3 no-print">
        <div className="space-y-1"><Label>Period</Label>
          <NativeSelect value={mode} onChange={(e) => setMode(e.target.value as Mode)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="custom">Custom range</option></NativeSelect>
        </div>
        {mode !== 'custom' ? (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" onClick={() => step(-1)} aria-label="Previous period"><ChevronLeft /></Button>
            <span className="flex min-w-48 items-center justify-center gap-1.5 text-sm font-medium"><CalendarDays className="size-4" />{label}</span>
            <Button variant="outline" size="icon-sm" onClick={() => step(1)} aria-label="Next period"><ChevronRight /></Button>
            <Input type="date" className="ml-2 h-8 w-40" value={anchor.toISOString().slice(0, 10)} onChange={(e) => e.target.value && setAnchor(new Date(`${e.target.value}T12:00:00`))} aria-label="Pick date" />
          </div>
        ) : (
          <>
            <div className="space-y-1"><Label>From</Label><Input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></div>
            <div className="space-y-1"><Label>To</Label><Input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div>
          </>
        )}
        <div className="w-40 space-y-1"><Label>Company</Label><CompanySelect placeholder="All" value={f.company_id} onChange={(v) => setF({ ...f, company_id: v, unit_id: undefined })} /></div>
        <div className="w-40 space-y-1"><Label>Unit</Label><UnitSelect placeholder="All" companyId={f.company_id} value={f.unit_id} onChange={(v) => setF({ ...f, unit_id: v })} /></div>
        <div className="w-40 space-y-1"><Label>Department</Label><DepartmentSelect placeholder="All" companyId={f.company_id} unitId={f.unit_id} value={f.department_id} onChange={(v) => setF({ ...f, department_id: v })} /></div>
        <div className="w-44 space-y-1"><Label>Employee</Label><EmployeeSelect placeholder="All" companyId={f.company_id} value={f.employee_id} onChange={(v) => setF({ ...f, employee_id: v })} /></div>
      </Card>

      <div className="flex flex-wrap gap-2 no-print">
        {([['all', `All (${stats.total})`], ['carried', `Carried forward (${stats.carried})`], ['new', `New (${stats.created})`], ['completed', `Completed (${stats.completed})`], ['overdue', `Overdue at close (${stats.overdue})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setShow(k)} className={`h-8 rounded-full border px-3 text-xs font-medium cursor-pointer ${show === k ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'}`}>{l}</button>
        ))}
      </div>
      <p className="hidden text-sm font-semibold print:block">Task history: {label}</p>

      {error && <p className="text-xs text-destructive">{errorMessage(error)}</p>}
      {isLoading ? <Skeleton className="h-64" /> : !rows.length ? <Card><EmptyState title="No task activity in this period" /></Card> : (
        <div className="overflow-x-auto rounded-lg border bg-card print-full">
          <table className="w-full min-w-[1200px] text-xs">
            <thead className="bg-muted text-left text-muted-foreground"><tr>
              {['Task ID', 'Description', 'Assigned from → to', 'Priority', 'Commitment', 'Status movement', 'Remarks in period', 'Last update'].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.task_id} className={`border-t align-top ${r.is_overdue_at_close ? 'bg-red-500/[0.05]' : r.is_completed_in_range ? 'bg-emerald-500/[0.05]' : ''}`}>
                <td className="px-2 py-2">
                  <button onClick={() => openTask(r.task_id)} className="font-mono font-medium text-primary hover:underline cursor-pointer">{r.task_code}</button>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {r.is_carried_forward && <Badge color="#f59e0b">Carried fwd</Badge>}
                    {r.is_new_in_range && <Badge color="#2563eb">New</Badge>}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">{fmtDate(r.task_date)}</div>
                </td>
                <td className="max-w-72 px-2 py-2"><p className="whitespace-pre-wrap">{r.description}</p><p className="mt-1 text-[11px] text-muted-foreground">{[r.company_name, r.unit_name, r.department_name].filter(Boolean).join(' · ')}</p></td>
                <td className="px-2 py-2 whitespace-nowrap">{r.assigned_from_name ?? '—'} → <span className="font-medium">{r.assigned_to_name ?? '—'}</span></td>
                <td className="px-2 py-2">{r.priority_name && <Badge color={r.priority_color}>{r.priority_name}</Badge>}</td>
                <td className="px-2 py-2 whitespace-nowrap"><div>{fmtDateTime(r.revised_commitment_at)}</div>{r.original_commitment_at && r.original_commitment_at !== r.revised_commitment_at && <div className="text-[11px] text-muted-foreground line-through">{fmtDateTime(r.original_commitment_at)}</div>}</td>
                <td className="px-2 py-2"><div className="flex flex-wrap items-center gap-1">{r.opening_status ? <Badge color={r.opening_status_color}>{r.opening_status}</Badge> : <span className="text-muted-foreground">New</span>}<span>→</span><Badge color={r.closing_status_color}>{r.closing_status}</Badge></div></td>
                <td className="max-w-96 px-2 py-2">{r.daily_remarks?.length ? <ul className="space-y-1">{r.daily_remarks.map((d, i) => <li key={i}><span className="text-[11px] text-muted-foreground">{fmtDateTime(d.at)} · {d.by}:</span> {d.text}</li>)}</ul> : <span className="text-muted-foreground">No remarks</span>}</td>
                <td className="px-2 py-2 whitespace-nowrap"><div>{fmtDateTime(r.updated_at)}</div><div className="text-[11px] text-muted-foreground">{r.updated_by_name}</div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}
