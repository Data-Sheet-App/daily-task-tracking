import * as React from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import type { ColumnSizingState, RowSelectionState, SortingState, VisibilityState } from '@tanstack/react-table'
import { ChevronLeft, ChevronRight, Columns3, Download, FileSpreadsheet, Plus, RefreshCw, Rows3, Save, Upload, Bookmark, Trash2 } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, PageHeader } from '@/components/ui/misc'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay'
import { useConfirm } from '@/components/ui/confirm'
import { exportRows } from '@/lib/excel'
import { supabase, errorMessage } from '@/lib/supabase'
import { useLocalStorage } from '@/lib/utils'
import { useSettings, usePriorities, useStatuses } from '@/lib/lookups'
import { fromLocalInput } from '@/lib/format'
import { fetchAllTasks, useInvalidateTasks, useTasks, type TaskFilters } from './api'
import { TaskFilterBar } from './TaskFilterBar'
import { COLUMN_LABELS, TaskCards, TaskTable } from './TaskTable'
import { useTaskDrawer } from './TaskDrawerContext'
import { TASK_EXPORT_COLUMNS } from './exportColumns'
import { ImportTasksDialog } from './ImportTasksDialog'
import { AssigneeSelect } from './fields'

export type TrackerVariant = 'all' | 'mine' | 'overdue' | 'review'

const VARIANTS: Record<TrackerVariant, { title: string; description: string; filters: TaskFilters; locked: (keyof TaskFilters)[] }> = {
  all: { title: 'Task Tracker', description: 'All tasks within your access scope', filters: {}, locked: [] },
  mine: { title: 'My Tasks', description: 'Tasks assigned to you', filters: { mine: true }, locked: ['mine'] },
  overdue: { title: 'Overdue Tasks', description: 'Open tasks past their commitment date', filters: { overdue: true }, locked: ['overdue'] },
  review: { title: 'Pending Review', description: 'Tasks submitted for review and approval', filters: { pending_review: true }, locked: ['pending_review'] },
}

const DEFAULT_HIDDEN: VisibilityState = { company_name: false, task_type_name: false, task_age_minutes: false, completed_at: false }

function useIsMobile() {
  const [m, setM] = React.useState(() => window.matchMedia('(max-width: 767px)').matches)
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const h = () => setM(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  return m
}

interface SavedView { id: string; view_name: string; config: { filters: TaskFilters; visibility: VisibilityState; sorting: SortingState }; is_default: boolean }

export function TrackerPage({ variant }: { variant: TrackerVariant }) {
  const v = VARIANTS[variant]
  const { ctx, can } = useAuth()
  const { data: settings } = useSettings()
  const [params, setParams] = useSearchParams()
  const { openCreate } = useTaskDrawer()
  const isMobile = useIsMobile()
  const [filters, setFilters] = React.useState<TaskFilters>(() => ({ ...v.filters, q: params.get('q') ?? undefined }))
  const [page, setPage] = React.useState(0)
  const [pageSize, setPageSize] = useLocalStorage('dtt.tracker.pageSize', Number(settings?.default_page_size ?? 50))
  const [sorting, setSorting] = useLocalStorage<SortingState>(`dtt.tracker.${variant}.sort`, [{ id: 'task_date', desc: true }])
  const [visibility, setVisibility] = useLocalStorage<VisibilityState>('dtt.tracker.columns', DEFAULT_HIDDEN)
  const [sizing, setSizing] = useLocalStorage<ColumnSizingState>('dtt.tracker.sizing', {})
  const [density, setDensity] = useLocalStorage<'compact' | 'comfortable'>('dtt.tracker.density', 'compact')
  const [selection, setSelection] = React.useState<RowSelectionState>({})
  const [importOpen, setImportOpen] = React.useState(false)
  const invalidate = useInvalidateTasks()

  React.useEffect(() => { setFilters({ ...v.filters, q: params.get('q') ?? undefined }); setPage(0); setSelection({}) }, [variant]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { const q = params.get('q'); if (q !== null && q !== (filters.q ?? '')) setFilters((f) => ({ ...f, q: q || undefined })) }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  const changeFilters = (f: TaskFilters) => {
    setFilters(f); setPage(0); setSelection({})
    if (params.get('q') !== null && (f.q ?? '') !== params.get('q')) { params.delete('q'); setParams(params, { replace: true }) }
  }

  const { data, isFetching, isLoading, error, refetch } = useTasks({ filters, page, pageSize, sort: sorting }, ctx?.employee?.id)
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const selectedIds = Object.keys(selection).filter((k) => selection[k])

  const doExport = async (format: 'xlsx' | 'csv', selectedOnly = false) => {
    if (!can('data.export')) { toast.error('You are not permitted to export data.'); return }
    try {
      const all = selectedOnly ? rows.filter((r) => selection[r.id]) : await fetchAllTasks(filters, ctx?.employee?.id)
      exportRows(all, TASK_EXPORT_COLUMNS, `tasks-${new Date().toISOString().slice(0, 10)}`, format, 'Tasks')
      toast.success(`Exported ${all.length} tasks`)
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <div>
      <PageHeader title={v.title} description={`${v.description} · ${total} task${total === 1 ? '' : 's'}`} actions={<>
        <SavedViews variant={variant} current={{ filters, visibility, sorting }} onApply={(c) => { setFilters({ ...c.filters, ...v.filters }); setVisibility(c.visibility ?? DEFAULT_HIDDEN); setSorting(c.sorting ?? []); setPage(0); setSelection({}) }} />
        <Button variant="outline" size="sm" onClick={() => { void refetch(); invalidate() }} aria-label="Refresh"><RefreshCw className={isFetching ? 'animate-spin' : ''} /></Button>
        {can('data.import') && can('task.create') && <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}><Upload />Import</Button>}
        {can('data.export') && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Download />Export</Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => void doExport('xlsx')}><FileSpreadsheet />Excel (all filtered)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void doExport('csv')}><FileSpreadsheet />CSV (all filtered)</DropdownMenuItem>
              <DropdownMenuItem disabled={!selectedIds.length} onSelect={() => void doExport('xlsx', true)}><FileSpreadsheet />Excel (selected rows)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {can('task.create') && <Button size="sm" onClick={() => openCreate()}><Plus />New task</Button>}
      </>} />

      {can('task.create') && !isMobile && <QuickAdd />}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <TaskFilterBar filters={filters} onChange={changeFilters} lockedKeys={v.locked} />
        {!isMobile && (
          <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Columns3 />Columns</Button></DropdownMenuTrigger>
              <DropdownMenuContent className="max-h-96 overflow-y-auto">
                <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                {Object.entries(COLUMN_LABELS).filter(([k]) => k !== 'task_code').map(([k, label]) => (
                  <DropdownMenuCheckboxItem key={k} checked={visibility[k] !== false} onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(c) => setVisibility({ ...visibility, [k]: !!c })}>{label}</DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setVisibility(DEFAULT_HIDDEN); setSizing({}) }}>Reset layout</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" size="sm" onClick={() => setDensity(density === 'compact' ? 'comfortable' : 'compact')} title="Toggle row density"><Rows3 />{density === 'compact' ? 'Compact' : 'Comfortable'}</Button>
          </div>
        )}
      </div>

      {selectedIds.length > 0 && <BulkBar ids={selectedIds} onDone={() => setSelection({})} onExport={() => void doExport('xlsx', true)} />}
      {error && <p className="mb-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{errorMessage(error)}</p>}

      {isMobile ? <TaskCards rows={rows} loading={isLoading} /> : (
        <TaskTable rows={rows} loading={isLoading} sorting={sorting} onSortingChange={(s) => { setSorting(s); setPage(0) }} visibility={visibility} onVisibilityChange={setVisibility}
          sizing={sizing} onSizingChange={setSizing} selection={selection} onSelectionChange={setSelection} density={density} />
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{total ? `Showing ${page * pageSize + 1}–${Math.min(total, (page + 1) * pageSize)} of ${total}` : 'No results'}</span>
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <NativeSelect className="h-8" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }}>
            {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}
          </NativeSelect>
          <Button variant="outline" size="icon-sm" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
          <span>Page {page + 1} of {pages}</span>
          <Button variant="outline" size="icon-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
        </div>
      </div>
      <ImportTasksDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  )
}

function QuickAdd() {
  const { ctx, can } = useAuth()
  const invalidate = useInvalidateTasks()
  const { data: priorities = [] } = usePriorities()
  const [desc, setDesc] = React.useState('')
  const [to, setTo] = React.useState('')
  const [commit, setCommit] = React.useState('')
  const [priority, setPriority] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const emp = ctx?.employee
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const assignee = to || (!can('task.assign') ? emp?.id : '')
    if (!desc.trim()) { toast.error('Task description is required.'); return }
    if (!assignee) { toast.error('Assigned To is required.'); return }
    if (!commit) { toast.error('Commitment date is required.'); return }
    if (!emp) { toast.error('Your user is not linked to an employee record.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('create_task', { p_mode: 'assign', p_task: {
      description: desc.trim(), assigned_to_id: assignee, commitment_at: fromLocalInput(commit), priority_id: priority || null,
      company_id: emp.company_id, unit_id: emp.unit_id, department_id: emp.department_id, client_request_id: crypto.randomUUID(),
    } })
    setBusy(false)
    if (error) { toast.error(errorMessage(error)); return }
    toast.success(`Task created: ${(data as { task_code: string }).task_code}`)
    setDesc(''); setCommit(''); invalidate()
  }
  return (
    <form onSubmit={submit} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-dashed bg-card p-2">
      <span className="px-1 text-xs font-semibold text-muted-foreground">Quick add</span>
      <Input className="h-8 min-w-60 flex-1" placeholder="Task description *" value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Quick add description" />
      {can('task.assign') && <div className="w-56"><AssigneeSelect companyId={emp?.company_id} className="h-8 w-full" placeholder="Assign to *" value={to} onChange={setTo} aria-label="Quick add assignee" /></div>}
      <Input type="datetime-local" className="h-8 w-48" value={commit} onChange={(e) => setCommit(e.target.value)} aria-label="Quick add commitment" />
      <NativeSelect className="h-8 w-32" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Quick add priority">
        <option value="">Priority</option>{priorities.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.priority_name}</option>)}
      </NativeSelect>
      <Button size="sm" type="submit" disabled={busy}><Plus />Add</Button>
    </form>
  )
}

function BulkBar({ ids, onDone, onExport }: { ids: string[]; onDone: () => void; onExport: () => void }) {
  const { can } = useAuth()
  const { data: statuses = [] } = useStatuses()
  const { data: priorities = [] } = usePriorities()
  const invalidate = useInvalidateTasks()
  const confirm = useConfirm()
  const [assignee, setAssignee] = React.useState('')
  const [commit, setCommit] = React.useState('')
  const run = async (changes: Record<string, unknown>, label: string, reasonLabel?: string, reasonRequired = true) => {
    let reason: string | null = null
    const r = await confirm({ title: `${label} for ${ids.length} task(s)?`, reasonLabel, reasonRequired, confirmText: 'Apply', destructive: label.includes('Cancel') })
    if (!r.ok) return
    reason = r.reason || null
    const { data, error } = await supabase.rpc('bulk_update_tasks', { p_task_ids: ids, p_changes: changes, p_reason: reason })
    if (error) { toast.error(errorMessage(error)); return }
    const res = data as { updated: number; errors: { task_code: string; message: string }[] }
    if (res.updated) toast.success(`${res.updated} task(s) updated`)
    if (res.errors.length) toast.error(`${res.errors.length} failed: ${res.errors.slice(0, 3).map((e) => `${e.task_code}: ${e.message}`).join('; ')}`, { duration: 8000 })
    invalidate(); onDone()
  }
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
      <span className="font-semibold">{ids.length} selected</span>
      <NativeSelect className="h-8" value="" onChange={(e) => {
        const s = statuses.find((x) => x.id === e.target.value); if (!s) return
        const needs = ['CANCELLED', 'REOPENED'].includes(s.status_code)
        void run({ status_id: s.id }, `Set status ${s.status_name}`, needs ? 'Reason' : 'Remark (optional)', needs)
      }} aria-label="Bulk status">
        <option value="">Change status…</option>{statuses.filter((s) => s.is_active && s.status_category !== 'review').map((s) => <option key={s.id} value={s.id}>{s.status_name}</option>)}
      </NativeSelect>
      {can('task.edit') && (
        <NativeSelect className="h-8" value="" onChange={(e) => e.target.value && void run({ priority_id: e.target.value }, 'Change priority')} aria-label="Bulk priority">
          <option value="">Change priority…</option>{priorities.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.priority_name}</option>)}
        </NativeSelect>
      )}
      {can('task.reassign') && (
        <div className="flex items-center gap-1">
          <div className="w-52"><AssigneeSelect className="h-8 w-full" placeholder="Reassign to…" value={assignee} onChange={setAssignee} /></div>
          <Button size="xs" variant="outline" disabled={!assignee} onClick={() => void run({ assigned_to_id: assignee }, 'Reassign', 'Remark (optional)', false)}>Reassign</Button>
        </div>
      )}
      <div className="flex items-center gap-1">
        <Input type="datetime-local" className="h-8 w-48" value={commit} onChange={(e) => setCommit(e.target.value)} aria-label="Bulk commitment" />
        <Button size="xs" variant="outline" disabled={!commit} onClick={() => void run({ commitment_at: fromLocalInput(commit) }, 'Revise commitment', 'Reason for revision')}>Set commitment</Button>
      </div>
      {can('data.export') && <Button size="xs" variant="outline" onClick={onExport}><Download />Export</Button>}
      <Button size="xs" variant="ghost" onClick={onDone}>Clear selection</Button>
    </div>
  )
}

function SavedViews({ variant, current, onApply }: { variant: string; current: SavedView['config']; onApply: (c: SavedView['config']) => void }) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const key = `tracker.${variant}`
  const { data: views = [] } = useQuery({
    queryKey: ['saved-views', key],
    queryFn: async () => {
      const { data, error } = await supabase.from('saved_table_views').select('*').eq('view_key', key).order('view_name')
      if (error) throw error
      return data as SavedView[]
    },
  })
  const [name, setName] = React.useState('')
  const save = async () => {
    if (!name.trim()) return
    const { error } = await supabase.from('saved_table_views').upsert({ user_id: session!.user.id, view_key: key, view_name: name.trim(), config: current }, { onConflict: 'user_id,view_key,view_name' })
    if (error) { toast.error(errorMessage(error)); return }
    toast.success('View saved'); setName(''); void qc.invalidateQueries({ queryKey: ['saved-views', key] })
  }
  const remove = async (id: string) => {
    const { error } = await supabase.from('saved_table_views').delete().eq('id', id)
    if (error) toast.error(errorMessage(error)); else void qc.invalidateQueries({ queryKey: ['saved-views', key] })
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Bookmark />Views</Button></DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuLabel>Saved views</DropdownMenuLabel>
        {!views.length && <p className="px-2 py-1 text-xs text-muted-foreground">No saved views yet.</p>}
        {views.map((v) => (
          <DropdownMenuItem key={v.id} onSelect={() => onApply(v.config)} className="justify-between">
            <span className="truncate">{v.view_name}</span>
            <button onClick={(e) => { e.stopPropagation(); void remove(v.id) }} className="text-muted-foreground hover:text-destructive cursor-pointer" aria-label={`Delete view ${v.view_name}`}><Trash2 className="size-3.5" /></button>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <div className="flex gap-1 p-1" onKeyDown={(e) => e.stopPropagation()}>
          <Input className="h-8" placeholder="Save current view as…" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="icon-sm" onClick={() => void save()} aria-label="Save view"><Save /></Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
