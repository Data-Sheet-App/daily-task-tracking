import * as React from 'react'
import { toast } from 'sonner'
import { Download, Loader2, Upload } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/overlay'
import { Button } from '@/components/ui/button'
import { readSheet, downloadTemplate } from '@/lib/excel'
import { supabase, errorMessage } from '@/lib/supabase'
import { useCompanies, useDepartments, useEmployees, usePriorities, useTaskTypes, useUnits } from '@/lib/lookups'
import { fromLocalInput } from '@/lib/format'
import { useInvalidateTasks } from './api'

const HEADERS = ['Task Date', 'Company Code', 'Unit Code', 'Department Code', 'Task Type', 'Task Description', 'Assigned To (Employee Code)', 'Priority', 'Commitment Date', 'Remark']

interface Parsed { row: number; payload?: Record<string, unknown>; error?: string; result?: string }

function toIso(v: unknown, dateOnlyTime = '18:00'): string | null {
  if (!v) return null
  if (v instanceof Date) return v.toISOString()
  const s = String(v).trim()
  if (!s) return null
  if (/[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) { const d = new Date(s); return isNaN(d.getTime()) ? null : d.toISOString() }
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s)
  if (m) return fromLocalInput(`${m[1]}T${m[2]}`)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return fromLocalInput(`${s}T${dateOnlyTime}`)
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d.toISOString()
}

export function ImportTasksDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: companies = [] } = useCompanies()
  const { data: units = [] } = useUnits()
  const { data: depts = [] } = useDepartments()
  const { data: emps = [] } = useEmployees()
  const { data: types = [] } = useTaskTypes()
  const { data: prios = [] } = usePriorities()
  const invalidate = useInvalidateTasks()
  const [rows, setRows] = React.useState<Parsed[]>([])
  const [busy, setBusy] = React.useState(false)

  const parse = async (file: File) => {
    try {
      const data = await readSheet(file)
      const lc = (s: unknown) => String(s ?? '').trim().toLowerCase()
      setRows(data.map((r, i) => {
        const errs: string[] = []
        const company = companies.find((c) => lc(c.company_code) === lc(r['Company Code']))
        if (!company) errs.push('Unknown company code')
        const unit = r['Unit Code'] ? units.find((u) => lc(u.unit_code) === lc(r['Unit Code']) && u.company_id === company?.id) : undefined
        if (r['Unit Code'] && !unit) errs.push('Unknown unit code')
        const dept = r['Department Code'] ? depts.find((d) => lc(d.department_code) === lc(r['Department Code'])) : undefined
        if (r['Department Code'] && !dept) errs.push('Unknown department code')
        const type = r['Task Type'] ? types.find((t) => lc(t.task_type_name) === lc(r['Task Type'])) : undefined
        if (r['Task Type'] && !type) errs.push('Unknown task type')
        const emp = emps.find((e) => lc(e.employee_code) === lc(r['Assigned To (Employee Code)']))
        if (!emp) errs.push('Unknown employee code')
        const prio = r['Priority'] ? prios.find((p) => lc(p.priority_name) === lc(r['Priority'])) : undefined
        if (r['Priority'] && !prio) errs.push('Unknown priority')
        const desc = String(r['Task Description'] ?? '').trim()
        if (!desc) errs.push('Description required')
        const commit = toIso(r['Commitment Date'])
        if (!commit) errs.push('Invalid commitment date')
        const taskDate = toIso(r['Task Date'], '00:00')
        if (commit && taskDate && commit < taskDate) errs.push('Commitment date is before task date')
        if (errs.length) return { row: i + 2, error: errs.join('; ') }
        return { row: i + 2, payload: {
          task_date: taskDate ?? undefined, company_id: company!.id, unit_id: unit?.id ?? null, department_id: dept?.id ?? null,
          task_type_id: type?.id ?? null, description: desc, assigned_to_id: emp!.id, priority_id: prio?.id ?? null, commitment_at: commit,
          remark: String(r['Remark'] ?? '').trim() || null,
        } }
      }))
    } catch (e) { toast.error(errorMessage(e)) }
  }

  const runImport = async () => {
    setBusy(true)
    const next = [...rows]
    let ok = 0
    for (const r of next) {
      if (!r.payload || r.result) continue
      const { data, error } = await supabase.rpc('create_task', { p_task: r.payload, p_mode: 'assign' })
      if (error) r.error = errorMessage(error)
      else { r.result = (data as { task_code: string }).task_code; ok++ }
      setRows([...next])
    }
    setBusy(false)
    invalidate()
    toast.success(`Imported ${ok} task(s)`)
  }

  const valid = rows.filter((r) => r.payload && !r.result && !r.error).length
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setRows([]) }}>
      <DialogContent title="Import tasks from Excel" description="Each row is validated and created through the same server-side rules as manual entry." className="max-w-3xl"
        footer={<>
          <Button variant="outline" onClick={() => downloadTemplate(HEADERS, ['2026-11-30 09:00', 'ACME', 'HYD', 'OPS', 'Operational', 'Sample task description', 'E004', 'High', '2026-12-02 18:00', 'Optional remark'], 'task-import-template')}><Download />Template</Button>
          <Button disabled={!valid || busy} onClick={() => void runImport()}>{busy && <Loader2 className="animate-spin" />}Import {valid} valid row(s)</Button>
        </>}>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-6 text-sm text-muted-foreground hover:bg-muted">
          <Upload className="size-4" /> Choose an .xlsx or .csv file
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void parse(f); e.target.value = '' }} />
        </label>
        {rows.length > 0 && (
          <div className="mt-3 max-h-80 overflow-auto rounded border text-xs">
            <table className="w-full">
              <thead className="sticky top-0 bg-muted text-left"><tr><th className="px-2 py-1">Row</th><th className="px-2">Description</th><th className="px-2">Result</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.row} className="border-t"><td className="px-2 py-1">{r.row}</td><td className="px-2">{String(r.payload?.description ?? '')}</td>
                  <td className="px-2">{r.result ? <span className="text-emerald-600">Created {r.result}</span> : r.error ? <span className="text-destructive">{r.error}</span> : <span className="text-muted-foreground">Ready</span>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
