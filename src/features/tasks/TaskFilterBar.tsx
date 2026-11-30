import * as React from 'react'
import { Filter, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay'
import { Checkbox, NativeSelect } from '@/components/ui/misc'
import { useStatuses } from '@/lib/lookups'
import { fromLocalInput, toLocalInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { TaskFilters } from './api'
import { CompanySelect, DepartmentSelect, EmployeeSelect, PrioritySelect, TaskTypeSelect, UnitSelect } from './fields'

const QUICK: { key: keyof TaskFilters; label: string }[] = [
  { key: 'mine', label: 'My tasks' },
  { key: 'hide_closed', label: 'Open only' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'due_today', label: 'Due today' },
  { key: 'pending_review', label: 'Pending review' },
  { key: 'drafts', label: 'Drafts' },
]

export function TaskFilterBar({ filters, onChange, lockedKeys = [] }: { filters: TaskFilters; onChange: (f: TaskFilters) => void; lockedKeys?: (keyof TaskFilters)[] }) {
  const [q, setQ] = React.useState(filters.q ?? '')
  React.useEffect(() => setQ(filters.q ?? ''), [filters.q])
  React.useEffect(() => {
    const t = setTimeout(() => { if ((filters.q ?? '') !== q) onChange({ ...filters, q: q || undefined }) }, 350)
    return () => clearTimeout(t)
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch })
  const advancedKeys: (keyof TaskFilters)[] = ['company_id', 'unit_id', 'department_id', 'task_type_id', 'priority_id', 'status_ids', 'assigned_to_id', 'assigned_from_id', 'date_from', 'date_to']
  const advancedCount = advancedKeys.filter((k) => { const v = filters[k]; return Array.isArray(v) ? v.length > 0 : !!v }).length
  const anyActive = advancedCount > 0 || QUICK.some((c) => filters[c.key] && !lockedKeys.includes(c.key)) || !!filters.q

  const clear = () => {
    const kept: TaskFilters = {}
    for (const k of lockedKeys) (kept as Record<string, unknown>)[k] = filters[k]
    setQ(''); onChange(kept)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-72">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ID, description, employee, remark…" className="pl-8" aria-label="Search tasks" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {QUICK.filter((c) => !lockedKeys.includes(c.key)).map((c) => (
          <button key={c.key} onClick={() => set({ [c.key]: filters[c.key] ? undefined : true })}
            className={cn('h-8 rounded-full border px-3 text-xs font-medium cursor-pointer', filters[c.key] ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
            {c.label}
          </button>
        ))}
      </div>
      <AdvancedFilters filters={filters} set={set} count={advancedCount} />
      {anyActive && <Button variant="ghost" size="sm" onClick={clear}><X />Clear</Button>}
    </div>
  )
}

function AdvancedFilters({ filters, set, count }: { filters: TaskFilters; set: (p: Partial<TaskFilters>) => void; count: number }) {
  const { data: statuses = [] } = useStatuses()
  const toggleStatus = (id: string) => {
    const cur = new Set(filters.status_ids ?? [])
    if (cur.has(id)) cur.delete(id); else cur.add(id)
    set({ status_ids: cur.size ? [...cur] : undefined })
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm"><Filter />Filters{count > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{count}</span>}</Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,560px)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Company</Label><CompanySelect placeholder="All companies" value={filters.company_id} onChange={(v) => set({ company_id: v || undefined, unit_id: undefined, department_id: undefined })} /></div>
          <div className="space-y-1"><Label>Unit / Location</Label><UnitSelect placeholder="All units" companyId={filters.company_id} value={filters.unit_id} onChange={(v) => set({ unit_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Department</Label><DepartmentSelect placeholder="All departments" companyId={filters.company_id} unitId={filters.unit_id} value={filters.department_id} onChange={(v) => set({ department_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Task type</Label><TaskTypeSelect placeholder="All types" value={filters.task_type_id} onChange={(v) => set({ task_type_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Priority</Label><PrioritySelect placeholder="All priorities" value={filters.priority_id} onChange={(v) => set({ priority_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Assigned to</Label><EmployeeSelect placeholder="Anyone" companyId={filters.company_id} value={filters.assigned_to_id} onChange={(v) => set({ assigned_to_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Assigned from</Label><EmployeeSelect placeholder="Anyone" companyId={filters.company_id} value={filters.assigned_from_id} onChange={(v) => set({ assigned_from_id: v || undefined })} /></div>
          <div className="space-y-1"><Label>Date field</Label>
            <NativeSelect className="w-full" value={filters.date_field ?? 'task_date'} onChange={(e) => set({ date_field: e.target.value as TaskFilters['date_field'] })}>
              <option value="task_date">Task date</option><option value="commitment_at">Commitment date</option><option value="completed_at">Completion date</option>
            </NativeSelect>
          </div>
          <div className="space-y-1"><Label>From</Label><Input type="datetime-local" value={toLocalInput(filters.date_from)} onChange={(e) => set({ date_from: fromLocalInput(e.target.value) ?? undefined })} /></div>
          <div className="space-y-1"><Label>To</Label><Input type="datetime-local" value={toLocalInput(filters.date_to)} onChange={(e) => set({ date_to: fromLocalInput(e.target.value) ?? undefined })} /></div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Status</Label>
            <div className="flex flex-wrap gap-3 pt-1">
              {statuses.map((s) => (
                <label key={s.id} className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={filters.status_ids?.includes(s.id) ?? false} onCheckedChange={() => toggleStatus(s.id)} />{s.status_name}
                </label>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
