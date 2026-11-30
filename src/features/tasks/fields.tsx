import { useMemo } from 'react'
import { NativeSelect } from '@/components/ui/misc'
import { useCompanies, useDepartments, useMappings, useUnits, useAssignableEmployees, useEmployees, usePriorities, useStatuses, useTaskTypes, filterDepartments } from '@/lib/lookups'
import type { TaskStatus } from '@/lib/types'

type SelProps = { value?: string | null; onChange: (v: string) => void; className?: string; disabled?: boolean; placeholder?: string; invalid?: boolean; id?: string; 'aria-label'?: string }

function Sel({ value, onChange, options, placeholder = 'Select…', className, disabled, invalid, id, ...rest }: SelProps & { options: { value: string; label: string }[] }) {
  return (
    <NativeSelect id={id} aria-label={rest['aria-label']} aria-invalid={invalid} disabled={disabled} className={className ?? 'w-full'} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </NativeSelect>
  )
}

export function CompanySelect(p: SelProps) {
  const { data = [] } = useCompanies()
  return <Sel {...p} options={data.filter((c) => c.is_active || c.id === p.value).map((c) => ({ value: c.id, label: c.company_name }))} />
}
export function UnitSelect({ companyId, ...p }: SelProps & { companyId?: string | null }) {
  const { data = [] } = useUnits()
  return <Sel {...p} options={data.filter((u) => (u.is_active || u.id === p.value) && (!companyId || u.company_id === companyId)).map((u) => ({ value: u.id, label: u.unit_name }))} />
}
export function DepartmentSelect({ companyId, unitId, ...p }: SelProps & { companyId?: string | null; unitId?: string | null }) {
  const { data: depts = [] } = useDepartments()
  const { data: maps = [] } = useMappings()
  const opts = useMemo(() => filterDepartments(depts, maps, companyId, unitId), [depts, maps, companyId, unitId])
  return <Sel {...p} options={opts.map((d) => ({ value: d.id, label: d.department_name }))} />
}
export function TaskTypeSelect(p: SelProps) {
  const { data = [] } = useTaskTypes()
  return <Sel {...p} options={data.filter((t) => t.is_active || t.id === p.value).map((t) => ({ value: t.id, label: t.task_type_name }))} />
}
export function PrioritySelect(p: SelProps) {
  const { data = [] } = usePriorities()
  return <Sel {...p} options={data.filter((t) => t.is_active || t.id === p.value).map((t) => ({ value: t.id, label: t.priority_name }))} />
}
export function StatusSelect({ filter, ...p }: SelProps & { filter?: (s: TaskStatus) => boolean }) {
  const { data = [] } = useStatuses()
  return <Sel {...p} options={data.filter((s) => (s.is_active || s.id === p.value) && (!filter || filter(s) || s.id === p.value)).map((s) => ({ value: s.id, label: s.status_name }))} />
}
/** Employees the current user may assign to (server-filtered), optionally narrowed by org */
export function AssigneeSelect({ companyId, ...p }: SelProps & { companyId?: string | null }) {
  const { data = [] } = useAssignableEmployees()
  const { data: all = [] } = useEmployees()
  const list = data.filter((e) => !companyId || e.company_id === companyId)
  const current = p.value && !list.some((e) => e.id === p.value) ? all.find((e) => e.id === p.value) : undefined
  const opts = [...(current ? [current] : []), ...list]
  return <Sel {...p} options={opts.map((e) => ({ value: e.id, label: `${e.employee_name} (${e.employee_code})${e.designation ? ' – ' + e.designation : ''}` }))} />
}
export function EmployeeSelect({ companyId, ...p }: SelProps & { companyId?: string | null }) {
  const { data = [] } = useEmployees()
  return <Sel {...p} options={data.filter((e) => (e.is_active || e.id === p.value) && (!companyId || e.company_id === companyId)).map((e) => ({ value: e.id, label: `${e.employee_name} (${e.employee_code})` }))} />
}
