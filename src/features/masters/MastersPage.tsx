import * as React from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Pencil, Plus, Download, Search } from 'lucide-react'
import { supabase, errorMessage } from '@/lib/supabase'
import { Badge, Card, EmptyState, PageHeader, Skeleton, Switch, NativeSelect } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/input'
import { Dialog, DialogContent } from '@/components/ui/overlay'
import { useAuth } from '@/auth/AuthProvider'
import { exportRows } from '@/lib/excel'
import { useCompanies, useDepartments, useDesignations, useEmployees, useUnits } from '@/lib/lookups'

type FieldType = 'text' | 'textarea' | 'number' | 'color' | 'company' | 'unit' | 'department' | 'employee' | 'category' | 'email' | 'designation'
interface FieldDef { key: string; label: string; type?: FieldType; required?: boolean; list?: boolean; auto?: boolean }
interface EntityDef { table: string; title: string; description: string; order: string; fields: FieldDef[]; nameKey: string; system?: boolean }

const ENTITIES: Record<string, EntityDef> = {
  companies: { table: 'companies', title: 'Companies', description: 'Group companies', order: 'company_name', nameKey: 'company_name', fields: [
    { key: 'company_code', label: 'Company code', auto: true, list: true }, { key: 'company_name', label: 'Company name', required: true, list: true },
    { key: 'display_order', label: 'Display order', type: 'number' }] },
  units: { table: 'units', title: 'Units / Locations', description: 'Plants, offices and branches per company', order: 'unit_name', nameKey: 'unit_name', fields: [
    { key: 'company_id', label: 'Company', type: 'company', required: true, list: true }, { key: 'unit_code', label: 'Unit code', auto: true, list: true },
    { key: 'unit_name', label: 'Unit name', required: true, list: true }, { key: 'location', label: 'Location', list: true }, { key: 'display_order', label: 'Display order', type: 'number' }] },
  departments: { table: 'departments', title: 'Departments', description: 'Departments (map to companies/units in Dept–Unit Mapping)', order: 'department_name', nameKey: 'department_name', fields: [
    { key: 'department_code', label: 'Department code', auto: true, list: true }, { key: 'department_name', label: 'Department name', required: true, list: true },
    { key: 'display_order', label: 'Display order', type: 'number' }] },
  designations: { table: 'designations', title: 'Designations', description: 'Job titles used on the employee master', order: 'designation_name', nameKey: 'designation_name', fields: [
    { key: 'designation_code', label: 'Designation code', auto: true, list: true }, { key: 'designation_name', label: 'Designation', required: true, list: true },
    { key: 'display_order', label: 'Display order', type: 'number' }] },
  mappings: { table: 'department_unit_mappings', title: 'Department–Unit Mapping', description: 'Which departments operate in which company / unit', order: 'created_at', nameKey: 'department_id', fields: [
    { key: 'department_id', label: 'Department', type: 'department', required: true, list: true }, { key: 'company_id', label: 'Company', type: 'company', required: true, list: true },
    { key: 'unit_id', label: 'Unit (blank = all units)', type: 'unit', list: true }] },
  employees: { table: 'employees', title: 'Employees', description: 'Employee master and reporting structure', order: 'employee_name', nameKey: 'employee_name', fields: [
    { key: 'employee_code', label: 'Employee code', auto: true, list: true }, { key: 'employee_name', label: 'Employee name', required: true, list: true },
    { key: 'company_id', label: 'Company', type: 'company', required: true, list: true }, { key: 'unit_id', label: 'Unit', type: 'unit', list: true },
    { key: 'department_id', label: 'Department', type: 'department', list: true }, { key: 'designation', label: 'Designation', type: 'designation', list: true },
    { key: 'reporting_manager_id', label: 'Reporting manager', type: 'employee', list: true }, { key: 'email', label: 'Email', type: 'email', list: true },
    { key: 'mobile_number', label: 'Mobile number' }, { key: 'display_order', label: 'Display order', type: 'number' }] },
  'task-types': { table: 'task_types', title: 'Task Types', description: 'Classification of tasks', order: 'task_type_name', nameKey: 'task_type_name', fields: [
    { key: 'task_type_name', label: 'Task type', required: true, list: true }, { key: 'description', label: 'Description', type: 'textarea', list: true }, { key: 'display_order', label: 'Display order', type: 'number', list: true }] },
  priorities: { table: 'priorities', title: 'Priorities', description: 'Priority levels and colours', order: 'priority_level', nameKey: 'priority_name', fields: [
    { key: 'priority_name', label: 'Priority', required: true, list: true }, { key: 'priority_level', label: 'Level (higher = more urgent)', type: 'number', required: true, list: true },
    { key: 'display_color', label: 'Colour', type: 'color', required: true, list: true }, { key: 'display_order', label: 'Display order', type: 'number', list: true }] },
  statuses: { table: 'task_statuses', title: 'Task Statuses', description: 'Workflow statuses (system statuses cannot be removed)', order: 'display_order', nameKey: 'status_name', system: true, fields: [
    { key: 'status_code', label: 'Code', auto: true, list: true }, { key: 'status_name', label: 'Status', required: true, list: true },
    { key: 'status_category', label: 'Category', type: 'category', required: true, list: true }, { key: 'display_color', label: 'Colour', type: 'color', required: true, list: true },
    { key: 'display_order', label: 'Display order', type: 'number', list: true }] },
}

type Row = Record<string, unknown> & { id: string; is_active: boolean }

export function MastersPage() {
  const { entity = 'companies' } = useParams()
  const def = ENTITIES[entity]
  if (!def) return <EmptyState title="Unknown master" />
  return <MasterTable key={entity} def={def} />
}

function useRefLabels() {
  const { data: c = [] } = useCompanies(); const { data: u = [] } = useUnits(); const { data: d = [] } = useDepartments(); const { data: e = [] } = useEmployees()
  return (type: FieldType | undefined, v: unknown) => {
    if (!v) return ''
    if (type === 'company') return c.find((x) => x.id === v)?.company_name ?? ''
    if (type === 'unit') return u.find((x) => x.id === v)?.unit_name ?? ''
    if (type === 'department') return d.find((x) => x.id === v)?.department_name ?? ''
    if (type === 'employee') return e.find((x) => x.id === v)?.employee_name ?? ''
    return String(v)
  }
}

function MasterTable({ def }: { def: EntityDef }) {
  const { can } = useAuth()
  const qc = useQueryClient()
  const label = useRefLabels()
  const [q, setQ] = React.useState('')
  const [showInactive, setShowInactive] = React.useState(true)
  const [editing, setEditing] = React.useState<Row | 'new' | null>(null)
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['master', def.table],
    queryFn: async () => {
      const { data, error } = await supabase.from(def.table).select('*').order(def.order)
      if (error) throw error
      return data as Row[]
    },
  })
  const listFields = def.fields.filter((f) => f.list)
  const rows = data.filter((r) => (showInactive || r.is_active) && (!q || listFields.some((f) => label(f.type, r[f.key]).toLowerCase().includes(q.toLowerCase()))))
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['master', def.table] }); void qc.invalidateQueries({ queryKey: ['lookup'] }) }

  const toggleActive = async (r: Row) => {
    const { error } = await supabase.from(def.table).update({ is_active: !r.is_active }).eq('id', r.id)
    if (error) toast.error(errorMessage(error)); else { toast.success(r.is_active ? 'Deactivated' : 'Activated'); refresh() }
  }

  return (
    <div className="space-y-3">
      <PageHeader title={def.title} description={def.description} actions={<>
        {can('data.export') && <Button variant="outline" size="sm" onClick={() => exportRows(rows, [...listFields.map((f) => ({ header: f.label, value: (r: Row) => label(f.type, r[f.key]) })), { header: 'Active', value: (r: Row) => (r.is_active ? 'Yes' : 'No') }], def.table, 'xlsx')}><Download />Export</Button>}
        <Button size="sm" onClick={() => setEditing('new')}><Plus />Add</Button>
      </>} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72"><Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-8" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className="flex items-center gap-2 text-xs"><Switch checked={showInactive} onCheckedChange={setShowInactive} />Show inactive</label>
        <span className="text-xs text-muted-foreground">{rows.length} record(s)</span>
      </div>
      {error && <p className="text-xs text-destructive">{errorMessage(error)}</p>}
      <Card className="overflow-x-auto">
        {isLoading ? <div className="p-4"><Skeleton className="h-40" /></div> : !rows.length ? <EmptyState title="No records" /> : (
          <table className="w-full text-xs">
            <thead className="bg-muted text-left text-muted-foreground"><tr>{listFields.map((f) => <th key={f.key} className="px-3 py-2">{f.label}</th>)}<th className="px-3">Status</th><th className="w-24" /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={`border-t hover:bg-muted/40 ${r.is_active ? '' : 'opacity-60'}`}>
                {listFields.map((f) => <td key={f.key} className="px-3 py-2">{f.type === 'color' ? <Badge color={String(r[f.key])}>{String(r[f.key])}</Badge> : label(f.type, r[f.key]) || <span className="text-muted-foreground">{f.type === 'unit' ? 'All' : '—'}</span>}</td>)}
                <td className="px-3"><Badge color={r.is_active ? '#16a34a' : '#94a3b8'}>{r.is_active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="px-2 text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon-sm" onClick={() => setEditing(r)} aria-label="Edit"><Pencil /></Button>
                  <Switch checked={r.is_active} onCheckedChange={() => void toggleActive(r)} aria-label="Toggle active" />
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      {editing && <MasterForm def={def} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </div>
  )
}

function RefSelect({ type, value, onChange, companyId }: { type: FieldType; value: string; onChange: (v: string) => void; companyId?: string }) {
  const { data: c = [] } = useCompanies(); const { data: u = [] } = useUnits(); const { data: d = [] } = useDepartments(); const { data: e = [] } = useEmployees(); const { data: g = [] } = useDesignations()
  const opts = type === 'designation' ? g.filter((x) => x.is_active || x.designation_name === value).map((x) => [x.designation_name, x.designation_name])
    : type === 'company' ? c.map((x) => [x.id, x.company_name]) : type === 'unit' ? u.filter((x) => !companyId || x.company_id === companyId).map((x) => [x.id, x.unit_name])
    : type === 'department' ? d.map((x) => [x.id, x.department_name]) : type === 'employee' ? e.filter((x) => !companyId || x.company_id === companyId).map((x) => [x.id, `${x.employee_name} (${x.employee_code})`])
    : [['open', 'Open'], ['review', 'Review'], ['completed', 'Completed'], ['cancelled', 'Cancelled']]
  return <NativeSelect className="w-full" value={value} onChange={(ev) => onChange(ev.target.value)}><option value="">Select…</option>{opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</NativeSelect>
}

function MasterForm({ def, row, onClose, onSaved }: { def: EntityDef; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<Record<string, unknown>>(() => Object.fromEntries(def.fields.map((f) => [f.key, row?.[f.key] ?? (f.type === 'number' ? 0 : f.type === 'color' ? '#2563eb' : '')])))
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const isSystemStatus = def.system && !!row
  const save = async () => {
    const errs: Record<string, string> = {}
    for (const f of def.fields) if (f.required && (form[f.key] === '' || form[f.key] == null)) errs[f.key] = `${f.label} is required.`
    if (form.email && !/^\S+@\S+\.\S+$/.test(String(form.email))) errs.email = 'Enter a valid email.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    const payload = Object.fromEntries(def.fields.filter((f) => !f.auto).map((f) => [f.key, form[f.key] === '' ? null : f.type === 'number' ? Number(form[f.key]) : typeof form[f.key] === 'string' ? String(form[f.key]).trim() : form[f.key]]))
    setBusy(true)
    const res = row ? await supabase.from(def.table).update(payload).eq('id', row.id) : await supabase.from(def.table).insert(payload)
    setBusy(false)
    if (res.error) { toast.error(errorMessage(res.error)); return }
    toast.success(row ? 'Saved' : 'Created'); onSaved(); onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`${row ? 'Edit' : 'Add'} ${def.title.replace(/s$/, '')}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={() => void save()}>Save</Button></>}>
        <div className="grid gap-3">
          {def.fields.map((f) => (
            <Field key={f.key} label={f.label} required={f.required} error={errors[f.key]}>
              {f.type === 'textarea' ? <Textarea value={String(form[f.key] ?? '')} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                : f.type && ['company', 'unit', 'department', 'employee', 'category', 'designation'].includes(f.type) ? <RefSelect type={f.type} value={String(form[f.key] ?? '')} companyId={form.company_id as string} onChange={(v) => setForm({ ...form, [f.key]: v })} />
                : <Input type={f.type === 'number' ? 'number' : f.type === 'color' ? 'color' : f.type === 'email' ? 'email' : 'text'} disabled={f.auto || (isSystemStatus && f.key === 'status_category')} placeholder={f.auto ? 'Auto-generated on save' : undefined}
                    value={String(form[f.key] ?? '')} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} aria-invalid={!!errors[f.key]} />}
            </Field>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
