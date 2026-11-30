import * as React from 'react'
import { toast } from 'sonner'
import { Copy, Loader2, Paperclip, Play, Pause, Send, CheckCircle2, XCircle, RotateCcw, Ban, Trash2, Download, Undo2 } from 'lucide-react'
import { Sheet } from '@/components/ui/overlay'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/input'
import { Badge, Checkbox, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc'
import { useConfirm } from '@/components/ui/confirm'
import { useAuth } from '@/auth/AuthProvider'
import { useSettings, useStatuses } from '@/lib/lookups'
import { supabase, errorMessage, type DbError } from '@/lib/supabase'
import { fmtDateTime, fmtDuration, fmtRemaining, fromLocalInput, toLocalInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { TaskRow } from '@/lib/types'
import { useTaskDrawer } from './TaskDrawerContext'
import { useInvalidateTasks, useTask, useTaskTimeline, isClosed } from './api'
import { AssigneeSelect, CompanySelect, DepartmentSelect, EmployeeSelect, PrioritySelect, TaskTypeSelect, UnitSelect } from './fields'

type Form = {
  task_date: string; company_id: string; unit_id: string; department_id: string; task_type_id: string; description: string
  assigned_from_id: string; assigned_to_id: string; priority_id: string; commitment_at: string; status_id: string
  requires_review: boolean; remark: string; commitment_reason: string
}

function emptyForm(defaults: Record<string, unknown> | undefined, ctx: ReturnType<typeof useAuth>['ctx'], reviewDefault: boolean): Form {
  const emp = ctx?.employee
  return {
    task_date: toLocalInput(new Date().toISOString()),
    company_id: emp?.company_id ?? '', unit_id: emp?.unit_id ?? '', department_id: emp?.department_id ?? '',
    task_type_id: '', description: '', assigned_from_id: emp?.id ?? '', assigned_to_id: '', priority_id: '',
    commitment_at: '', status_id: '', requires_review: reviewDefault, remark: '', commitment_reason: '',
    ...(defaults as Partial<Form>),
  }
}

function formFromTask(t: TaskRow): Form {
  return {
    task_date: toLocalInput(t.task_date), company_id: t.company_id, unit_id: t.unit_id ?? '', department_id: t.department_id ?? '',
    task_type_id: t.task_type_id ?? '', description: t.description, assigned_from_id: t.assigned_from_id ?? '', assigned_to_id: t.assigned_to_id ?? '',
    priority_id: t.priority_id ?? '', commitment_at: toLocalInput(t.commitment_at), status_id: t.status_id,
    requires_review: t.requires_review, remark: '', commitment_reason: '',
  }
}

const EDITABLE: (keyof Form)[] = ['task_date', 'company_id', 'unit_id', 'department_id', 'task_type_id', 'description', 'assigned_from_id', 'assigned_to_id', 'priority_id', 'commitment_at', 'requires_review']

export function TaskDrawer() {
  const { state, close } = useTaskDrawer()
  const [dirty, setDirty] = React.useState(false)
  const confirm = useConfirm()
  const guardClose = async (e?: Event) => {
    if (!dirty) { close(); return }
    e?.preventDefault()
    const r = await confirm({ title: 'Discard unsaved changes?', description: 'You have unsaved changes in this task.', confirmText: 'Discard', destructive: true })
    if (r.ok) { setDirty(false); close() }
  }
  React.useEffect(() => { if (!state) setDirty(false) }, [state])

  return (
    <Sheet open={!!state} onOpenChange={(o) => { if (!o) void guardClose() }} onInteractOutside={(e) => { if (dirty) { e.preventDefault(); void guardClose(e) } }}
      title={state?.mode === 'create' ? 'New Task' : <TaskTitle id={state?.taskId} />}
      description={state?.mode === 'create' ? 'Create and assign a task. Fields marked * are required.' : 'Task details, remarks and complete history'}>
      {state?.mode === 'create' && <CreateTaskForm defaults={state.defaults} onDirty={setDirty} />}
      {state?.mode === 'view' && state.taskId && <TaskDetail id={state.taskId} onDirty={setDirty} />}
    </Sheet>
  )
}

function TaskTitle({ id }: { id?: string }) {
  const { data } = useTask(id)
  if (!data) return <span>Task</span>
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-mono">{data.task_code}</span>
      <Badge color={data.status_color}>{data.status_name}</Badge>
      {data.is_overdue && <Badge color="#dc2626">Overdue</Badge>}
      {data.is_draft && <Badge color="#94a3b8">Draft</Badge>}
    </span>
  )
}

function useFieldErrors() {
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const fromError = (e: unknown) => {
    const err = e as DbError
    if (err?.hint && /^[a-z_]+$/.test(err.hint)) setErrors({ [err.hint]: err.message })
    toast.error(errorMessage(e))
  }
  return { errors, setErrors, fromError }
}

function validate(f: Form, assign: boolean): Record<string, string> {
  const e: Record<string, string> = {}
  if (!f.description.trim()) e.description = 'Task description is required.'
  if (!f.company_id) e.company_id = 'Company is required.'
  if (assign) {
    if (!f.assigned_to_id) e.assigned_to_id = 'Assigned To is required.'
    if (!f.commitment_at) e.commitment_at = 'Commitment date is required.'
  }
  if (f.commitment_at && f.task_date && f.commitment_at < f.task_date) e.commitment_at = 'Commitment date cannot be earlier than the task date.'
  return e
}

function TaskFormFields({ f, set, errors, canChangeAssigner, canAssign, readOnly, showCommitReason, assigneeOnly }: {
  f: Form; set: (patch: Partial<Form>) => void; errors: Record<string, string>; canChangeAssigner: boolean; canAssign: boolean
  readOnly?: boolean; showCommitReason?: boolean; assigneeOnly?: boolean
}) {
  const ro = readOnly || assigneeOnly
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Task description" required error={errors.description} className="sm:col-span-2">
        <Textarea value={f.description} disabled={ro} rows={3} onChange={(e) => set({ description: e.target.value })} aria-invalid={!!errors.description} placeholder="Describe the work to be done" />
      </Field>
      <Field label="Task date" error={errors.task_date}>
        <Input type="datetime-local" value={f.task_date} disabled={ro} onChange={(e) => set({ task_date: e.target.value })} />
      </Field>
      <Field label="Task type" error={errors.task_type_id}>
        <TaskTypeSelect value={f.task_type_id} disabled={ro} onChange={(v) => set({ task_type_id: v })} />
      </Field>
      <Field label="Company" required error={errors.company_id}>
        <CompanySelect value={f.company_id} disabled={ro} invalid={!!errors.company_id} onChange={(v) => set({ company_id: v, unit_id: '', department_id: '', assigned_to_id: '' })} />
      </Field>
      <Field label="Unit / Location" error={errors.unit_id}>
        <UnitSelect companyId={f.company_id} value={f.unit_id} disabled={ro || !f.company_id} onChange={(v) => set({ unit_id: v, department_id: '' })} />
      </Field>
      <Field label="Department" error={errors.department_id}>
        <DepartmentSelect companyId={f.company_id} unitId={f.unit_id} value={f.department_id} disabled={ro || !f.company_id} onChange={(v) => set({ department_id: v })} />
      </Field>
      <Field label="Priority" error={errors.priority_id}>
        <PrioritySelect value={f.priority_id} disabled={ro} onChange={(v) => set({ priority_id: v })} />
      </Field>
      <Field label="Assigned from" error={errors.assigned_from_id}>
        <EmployeeSelect value={f.assigned_from_id} disabled={ro || !canChangeAssigner} onChange={(v) => set({ assigned_from_id: v })} />
      </Field>
      <Field label="Assigned to" required error={errors.assigned_to_id}>
        <AssigneeSelect companyId={f.company_id} value={f.assigned_to_id} disabled={ro || !canAssign} invalid={!!errors.assigned_to_id} onChange={(v) => set({ assigned_to_id: v })} />
      </Field>
      <Field label="Commitment date & time" required error={errors.commitment_at}>
        <Input type="datetime-local" value={f.commitment_at} disabled={readOnly} min={f.task_date} aria-invalid={!!errors.commitment_at} onChange={(e) => set({ commitment_at: e.target.value })} />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <Checkbox checked={f.requires_review} disabled={ro} onCheckedChange={(c) => set({ requires_review: c === true })} />
        Requires review before completion
      </label>
      {showCommitReason && (
        <Field label="Reason for commitment revision" required error={errors.commitment_reason ?? errors.reason} className="sm:col-span-2">
          <Textarea value={f.commitment_reason} onChange={(e) => set({ commitment_reason: e.target.value })} aria-invalid={!!errors.commitment_reason} placeholder="Why is the commitment date changing?" />
        </Field>
      )}
    </div>
  )
}

function CreateTaskForm({ defaults, onDirty }: { defaults?: Record<string, unknown>; onDirty: (d: boolean) => void }) {
  const { ctx, can } = useAuth()
  const { data: settings } = useSettings()
  const { close, openTask } = useTaskDrawer()
  const invalidate = useInvalidateTasks()
  const [f, setF] = React.useState<Form>(() => emptyForm(defaults, ctx, settings?.review_required !== false))
  const [busy, setBusy] = React.useState<'draft' | 'assign' | null>(null)
  const { errors, setErrors, fromError } = useFieldErrors()
  const requestId = React.useRef(crypto.randomUUID())
  const canAssign = can('task.assign')

  React.useEffect(() => {
    if (!canAssign && ctx?.employee && !f.assigned_to_id) setF((p) => ({ ...p, assigned_to_id: ctx.employee!.id }))
  }, [canAssign, ctx, f.assigned_to_id])

  const set = (patch: Partial<Form>) => { setF((p) => ({ ...p, ...patch })); onDirty(true); setErrors({}) }

  const save = async (mode: 'draft' | 'assign', another = false) => {
    const errs = validate(f, mode === 'assign')
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(mode)
    try {
      const payload = {
        task_date: fromLocalInput(f.task_date), company_id: f.company_id, unit_id: f.unit_id || null, department_id: f.department_id || null,
        task_type_id: f.task_type_id || null, description: f.description.trim(), assigned_from_id: f.assigned_from_id || null,
        assigned_to_id: f.assigned_to_id || null, priority_id: f.priority_id || null, commitment_at: fromLocalInput(f.commitment_at),
        requires_review: f.requires_review, remark: f.remark.trim() || null, client_request_id: requestId.current,
      }
      const { data, error } = await supabase.rpc('create_task', { p_task: payload, p_mode: mode })
      if (error) throw error
      const t = data as { id: string; task_code: string }
      toast.success(`${mode === 'draft' ? 'Draft saved' : 'Task created and assigned'}: ${t.task_code}`)
      invalidate()
      onDirty(false)
      requestId.current = crypto.randomUUID()
      if (another) setF((p) => ({ ...emptyForm(undefined, ctx, p.requires_review), company_id: p.company_id, unit_id: p.unit_id, department_id: p.department_id, task_type_id: p.task_type_id, priority_id: p.priority_id }))
      else { close(); openTask(t.id) }
    } catch (e) {
      fromError(e)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4 p-5">
      <TaskFormFields f={f} set={set} errors={errors} canChangeAssigner={can('task.change_assigner')} canAssign={canAssign} />
      <Field label="Initial remark (optional)">
        <Textarea value={f.remark} onChange={(e) => set({ remark: e.target.value })} placeholder="Any instructions for the assignee" />
      </Field>
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button variant="outline" disabled={!!busy} onClick={() => void save('draft')}>{busy === 'draft' && <Loader2 className="animate-spin" />}Save as draft</Button>
        <Button variant="secondary" disabled={!!busy} onClick={() => void save('assign', true)}>Save &amp; add another</Button>
        <Button disabled={!!busy} onClick={() => void save('assign')}>{busy === 'assign' && <Loader2 className="animate-spin" />}Save &amp; assign</Button>
      </div>
    </div>
  )
}

function TaskDetail({ id, onDirty }: { id: string; onDirty: (d: boolean) => void }) {
  const { data: task, isLoading, error } = useTask(id)
  if (isLoading) return <div className="space-y-3 p-5"><Skeleton className="h-8" /><Skeleton className="h-40" /><Skeleton className="h-24" /></div>
  if (error || !task) return <p className="p-5 text-sm text-destructive">{error ? errorMessage(error) : 'Task not found or you no longer have access to it.'}</p>
  return <TaskDetailInner key={task.updated_at} task={task} onDirty={onDirty} />
}

function TaskDetailInner({ task, onDirty }: { task: TaskRow; onDirty: (d: boolean) => void }) {
  const { ctx, can } = useAuth()
  const { data: statuses = [] } = useStatuses()
  const { close, openTask } = useTaskDrawer()
  const invalidate = useInvalidateTasks()
  const confirm = useConfirm()
  const [f, setF] = React.useState<Form>(() => formFromTask(task))
  const { errors, setErrors, fromError } = useFieldErrors()
  const [busy, setBusy] = React.useState(false)
  const [tab, setTab] = React.useState('details')

  const me = ctx?.employee?.id
  const isAssignee = !!me && task.assigned_to_id === me
  const isAssigner = !!me && task.assigned_from_id === me
  const scopeManage = ctx?.is_super_admin || can('task.edit') || isAssigner || task.created_by === ctx?.profile.id
  const closed = isClosed(task)
  const assigneeOnly = !scopeManage && isAssignee
  const readOnly = closed || (!scopeManage && !isAssignee)
  const commitChanged = !task.is_draft && f.commitment_at !== toLocalInput(task.commitment_at)
  const dirtyKeys = EDITABLE.filter((k) => f[k] !== formFromTask(task)[k])

  const set = (patch: Partial<Form>) => { setF((p) => ({ ...p, ...patch })); onDirty(true); setErrors({}) }

  const run = async (fn: string, args: Record<string, unknown>, msg: string) => {
    setBusy(true)
    try {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
      toast.success(msg)
      onDirty(false)
      invalidate()
    } catch (e) { fromError(e) } finally { setBusy(false) }
  }

  const saveChanges = async (assignDraft = false) => {
    const errs = validate(f, assignDraft || !task.is_draft)
    if (commitChanged && !f.commitment_reason.trim()) errs.commitment_reason = 'A reason is required when revising the commitment date.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    const changes: Record<string, unknown> = {}
    for (const k of dirtyKeys) {
      const v = f[k]
      changes[k] = k === 'task_date' || k === 'commitment_at' ? fromLocalInput(v as string) : v === '' ? null : v
    }
    if (assignDraft) changes.is_draft = false
    if (!Object.keys(changes).length) { toast.info('No changes to save.'); return }
    await run('update_task', { p_task_id: task.id, p_changes: changes, p_reason: f.commitment_reason.trim() || null, p_expected_updated_at: task.updated_at },
      assignDraft ? 'Task assigned' : 'Task updated')
  }

  const statusOf = (code: string) => statuses.find((s) => s.status_code === code)
  const changeStatus = async (code: string, opts?: { reason?: string; required?: boolean; title?: string }) => {
    const st = statusOf(code)
    if (!st) return
    let reason: string | null = null
    if (opts?.reason) {
      const r = await confirm({ title: opts.title ?? `Change status to ${st.status_name}`, reasonLabel: opts.reason, reasonRequired: opts.required ?? true, confirmText: st.status_name, destructive: code === 'CANCELLED' })
      if (!r.ok) return
      reason = r.reason || null
    }
    await run('change_task_status', { p_task_id: task.id, p_status_id: st.id, p_reason: reason }, `Status changed to ${st.status_name}`)
  }

  const submitReview = async () => {
    const r = await confirm({ title: 'Submit for review', description: 'The assigner will be notified to review this task.', reasonLabel: 'Completion remark', reasonRequired: false, confirmText: 'Submit' })
    if (r.ok) await run('submit_task_for_review', { p_task_id: task.id, p_remark: r.reason || null }, 'Submitted for review')
  }
  const review = async (approve: boolean) => {
    const r = await confirm({ title: approve ? 'Approve and complete task' : 'Return task for rework', reasonLabel: approve ? 'Review remark' : 'Reason for returning', reasonRequired: !approve, confirmText: approve ? 'Approve' : 'Return', destructive: !approve })
    if (r.ok) await run('review_task', { p_task_id: task.id, p_approve: approve, p_remark: r.reason || null }, approve ? 'Task approved and completed' : 'Task returned to assignee')
  }
  const duplicate = async () => {
    const { data, error } = await supabase.rpc('duplicate_task', { p_task_id: task.id })
    if (error) { fromError(error); return }
    invalidate()
    toast.success(`Draft copy created: ${(data as TaskRow).task_code}`)
    openTask((data as TaskRow).id)
  }
  const del = async () => {
    const r = await confirm({ title: 'Delete draft task?', description: 'Drafts can be deleted permanently. This cannot be undone.', destructive: true, confirmText: 'Delete' })
    if (!r.ok) return
    const { error } = await supabase.rpc('delete_task', { p_task_id: task.id })
    if (error) { fromError(error); return }
    invalidate(); toast.success('Draft deleted'); onDirty(false); close()
  }

  const canReview = task.status_category === 'review' && (ctx?.is_super_admin || ((can('task.review') || can('task.approve')) && (isAssigner || can('task.view_all'))))
  const selfAssigned = isAssignee && isAssigner
  const needReview = task.requires_review && !selfAssigned
  const actions: React.ReactNode[] = []
  if (!task.is_draft && !closed && task.status_category === 'open' && (isAssignee || scopeManage)) {
    if (task.status_code !== 'IN_PROGRESS') actions.push(<Button key="start" size="sm" variant="outline" disabled={busy} onClick={() => void changeStatus('IN_PROGRESS')}><Play />Start</Button>)
    if (task.status_code !== 'ON_HOLD') actions.push(<Button key="hold" size="sm" variant="outline" disabled={busy} onClick={() => void changeStatus('ON_HOLD', { reason: 'Reason for hold', required: false })}><Pause />Hold</Button>)
    if (isAssignee && needReview) actions.push(<Button key="submit" size="sm" disabled={busy} onClick={() => void submitReview()}><Send />Submit for review</Button>)
    if (!needReview || (scopeManage && can('task.approve'))) actions.push(<Button key="complete" size="sm" disabled={busy} onClick={() => void changeStatus('COMPLETED', { reason: 'Completion remark', required: false, title: 'Mark task as completed' })}><CheckCircle2 />Complete</Button>)
  }
  if (canReview) {
    actions.push(<Button key="approve" size="sm" disabled={busy} onClick={() => void review(true)}><CheckCircle2 />Approve</Button>)
    actions.push(<Button key="return" size="sm" variant="outline" disabled={busy} onClick={() => void review(false)}><Undo2 />Return</Button>)
  }
  if (closed && can('task.reopen')) actions.push(<Button key="reopen" size="sm" variant="outline" disabled={busy} onClick={() => void changeStatus('REOPENED', { reason: 'Reason for reopening' })}><RotateCcw />Reopen</Button>)
  if (!closed && !task.is_draft && can('task.cancel') && scopeManage) actions.push(<Button key="cancel" size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => void changeStatus('CANCELLED', { reason: 'Reason for cancellation' })}><Ban />Cancel task</Button>)
  if (can('task.create')) actions.push(<Button key="dup" size="sm" variant="ghost" onClick={() => void duplicate()}><Copy />Duplicate</Button>)
  if (task.is_draft && (task.created_by === ctx?.profile.id || ctx?.is_super_admin)) actions.push(<Button key="del" size="sm" variant="ghost" className="text-destructive" onClick={() => void del()}><Trash2 />Delete draft</Button>)

  return (
    <div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-b bg-muted/40 px-5 py-3 text-xs sm:grid-cols-4">
        <Meta label="Assigned to" value={task.assigned_to_name ?? '—'} />
        <Meta label="Commitment" value={fmtDateTime(task.commitment_at) || '—'} />
        <Meta label={task.is_overdue ? 'Overdue by' : 'Remaining'} value={task.is_overdue ? fmtDuration(task.overdue_minutes) : fmtRemaining(task.remaining_minutes) || '—'} danger={task.is_overdue} />
        <Meta label="Task age" value={fmtDuration(task.task_age_minutes) || '—'} />
        <Meta label="Original commitment" value={fmtDateTime(task.original_commitment_at) || '—'} />
        <Meta label="Revisions" value={String(task.commitment_revision_count)} />
        <Meta label="Completed" value={fmtDateTime(task.completed_at) || '—'} />
        <Meta label="Last updated" value={`${fmtDateTime(task.updated_at)}${task.updated_by_name ? ' · ' + task.updated_by_name : ''}`} />
      </div>
      {actions.length > 0 && <div className="flex flex-wrap gap-2 border-b px-5 py-2.5">{actions}</div>}
      <Tabs value={tab} onValueChange={setTab} className="px-5 py-3">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="remarks">Remarks</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="commitments">Commitments</TabsTrigger>
          <TabsTrigger value="files">Attachments</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="mt-4 space-y-4">
          {closed && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">This task is {task.status_name.toLowerCase()}. Reopen it to make changes.</p>}
          <TaskFormFields f={f} set={set} errors={errors} readOnly={readOnly} assigneeOnly={assigneeOnly}
            canChangeAssigner={!!ctx?.is_super_admin || can('task.change_assigner')} canAssign={task.is_draft ? can('task.assign') : can('task.reassign')}
            showCommitReason={commitChanged} />
          {!readOnly && (
            <div className="flex justify-end gap-2 border-t pt-3">
              {dirtyKeys.length > 0 && <Button variant="ghost" onClick={() => { setF(formFromTask(task)); onDirty(false); setErrors({}) }}>Discard</Button>}
              <Button variant={task.is_draft ? 'outline' : 'default'} disabled={busy || !dirtyKeys.length} onClick={() => void saveChanges()}>{busy && <Loader2 className="animate-spin" />}Save changes</Button>
              {task.is_draft && <Button disabled={busy} onClick={() => void saveChanges(true)}>Assign task</Button>}
            </div>
          )}
        </TabsContent>
        <TabsContent value="remarks" className="mt-4"><RemarksTab task={task} canAdd={!readOnly || isAssignee || scopeManage} /></TabsContent>
        <TabsContent value="activity" className="mt-4"><ActivityTab id={task.id} /></TabsContent>
        <TabsContent value="commitments" className="mt-4"><CommitmentsTab id={task.id} /></TabsContent>
        <TabsContent value="files" className="mt-4"><AttachmentsTab task={task} canUpload={isAssignee || scopeManage} /></TabsContent>
      </Tabs>
    </div>
  )
}

function Meta({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('truncate font-medium', danger && 'text-destructive')} title={value}>{value}</p>
    </div>
  )
}

function RemarksTab({ task, canAdd }: { task: TaskRow; canAdd: boolean }) {
  const { data, isLoading } = useTaskTimeline(task.id)
  const invalidate = useInvalidateTasks()
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const add = async () => {
    if (!text.trim()) return
    setBusy(true)
    const { error } = await supabase.rpc('add_task_remark', { p_task_id: task.id, p_text: text.trim() })
    setBusy(false)
    if (error) { toast.error(errorMessage(error)); return }
    setText(''); invalidate(); toast.success('Remark added')
  }
  return (
    <div className="space-y-3">
      {canAdd && (
        <div className="space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a progress update or remark (previous remarks are kept)" rows={2}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void add() }} />
          <div className="flex justify-end"><Button size="sm" disabled={busy || !text.trim()} onClick={() => void add()}>Add remark</Button></div>
        </div>
      )}
      {isLoading ? <Skeleton className="h-20" /> : !data?.comments.length ? <p className="text-xs text-muted-foreground">No remarks yet.</p> : (
        <ol className="space-y-2">
          {data.comments.map((c) => (
            <li key={c.id} className="rounded-md border p-2.5">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span><span className="font-medium text-foreground">{c.employee_name ?? 'System'}</span>{c.designation ? ` · ${c.designation}` : ''}{c.comment_type !== 'remark' && <Badge className="ml-2" color="#7c3aed">{c.comment_type.replace(/_/g, ' ')}</Badge>}</span>
                <span>{fmtDateTime(c.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{c.comment_text}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

const ACTION_LABEL: Record<string, string> = {
  created: 'Created task', updated: 'Updated', status_changed: 'Changed status', assigned: 'Assigned task', reassigned: 'Reassigned',
  commitment_revised: 'Revised commitment', remark_added: 'Added remark', submitted_for_review: 'Submitted for review', approved: 'Approved',
  returned: 'Returned for rework', completed: 'Completed', reopened: 'Reopened', cancelled: 'Cancelled', attachment_added: 'Added attachment',
  attachment_removed: 'Removed attachment', duplicated: 'Duplicated from', draft_assigned: 'Assigned draft',
}
const FIELD_LABEL: Record<string, string> = {
  status_id: 'Status', assigned_to_id: 'Assigned to', assigned_from_id: 'Assigned from', priority_id: 'Priority', task_type_id: 'Task type',
  company_id: 'Company', unit_id: 'Unit', department_id: 'Department', description: 'Description', commitment_at: 'Commitment', task_date: 'Task date',
  requires_review: 'Requires review', remark: 'Remark', attachment: 'Attachment',
}

export function ActivityTab({ id }: { id: string }) {
  const { data, isLoading } = useTaskTimeline(id)
  if (isLoading) return <Skeleton className="h-32" />
  if (!data?.activity.length) return <p className="text-xs text-muted-foreground">No activity recorded.</p>
  return (
    <ol className="relative ml-2 space-y-3 border-l pl-4">
      {data.activity.map((a) => (
        <li key={a.id} className="relative">
          <span className="absolute -left-[21px] top-1 size-2.5 rounded-full border-2 border-card bg-primary" />
          <p className="text-xs"><span className="font-medium">{a.employee_name ?? 'System'}</span> · {ACTION_LABEL[a.action] ?? a.action.replace(/_/g, ' ')}{a.field_name && !['remark'].includes(a.field_name) ? ` · ${FIELD_LABEL[a.field_name] ?? a.field_name}` : ''}</p>
          {(a.old_value || a.new_value) && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {a.old_value && <span className="line-through decoration-muted-foreground/60">{a.old_value}</span>}
              {a.old_value && a.new_value && ' → '}
              {a.new_value && <span className="text-foreground">{a.new_value}</span>}
            </p>
          )}
          {typeof a.details?.reason === 'string' && <p className="mt-0.5 text-xs italic text-muted-foreground">Reason: {a.details.reason}</p>}
          <p className="text-[11px] text-muted-foreground">{fmtDateTime(a.created_at)}</p>
        </li>
      ))}
    </ol>
  )
}

function CommitmentsTab({ id }: { id: string }) {
  const { data, isLoading } = useTaskTimeline(id)
  if (isLoading) return <Skeleton className="h-24" />
  if (!data?.commitments.length) return <p className="text-xs text-muted-foreground">No commitment changes.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-left text-muted-foreground"><tr><th className="py-1.5 pr-3">Changed</th><th className="pr-3">Previous</th><th className="pr-3">New</th><th className="pr-3">Reason</th><th>By</th></tr></thead>
        <tbody>{data.commitments.map((c) => (
          <tr key={c.id} className="border-t align-top"><td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(c.created_at)}</td><td className="pr-3 whitespace-nowrap">{fmtDateTime(c.old_commitment_at) || 'Initial'}</td>
            <td className="pr-3 whitespace-nowrap font-medium">{fmtDateTime(c.new_commitment_at)}</td><td className="pr-3">{c.reason ?? '—'}</td><td className="whitespace-nowrap">{c.employee_name}</td></tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function AttachmentsTab({ task, canUpload }: { task: TaskRow; canUpload: boolean }) {
  const { data, isLoading } = useTaskTimeline(task.id)
  const { data: settings } = useSettings()
  const invalidate = useInvalidateTasks()
  const confirm = useConfirm()
  const [busy, setBusy] = React.useState(false)
  const maxMb = Number(settings?.max_attachment_mb ?? 10)
  const upload = async (file: File) => {
    if (file.size > maxMb * 1024 * 1024) { toast.error(`File exceeds the ${maxMb} MB limit.`); return }
    setBusy(true)
    try {
      const path = `${task.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`
      const up = await supabase.storage.from('task-attachments').upload(path, file, { contentType: file.type || undefined })
      if (up.error) throw up.error
      const ins = await supabase.from('task_attachments').insert({ task_id: task.id, file_path: path, file_name: file.name, file_size: file.size, mime_type: file.type || null })
      if (ins.error) { await supabase.storage.from('task-attachments').remove([path]); throw ins.error }
      toast.success('Attachment uploaded'); invalidate()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  const download = async (path: string) => {
    const { data, error } = await supabase.storage.from('task-attachments').createSignedUrl(path, 60)
    if (error) { toast.error(errorMessage(error)); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  const remove = async (a: { id: string; file_path: string; file_name: string }) => {
    const r = await confirm({ title: `Remove ${a.file_name}?`, destructive: true, confirmText: 'Remove' })
    if (!r.ok) return
    const { error } = await supabase.from('task_attachments').delete().eq('id', a.id)
    if (error) { toast.error(errorMessage(error)); return }
    await supabase.storage.from('task-attachments').remove([a.file_path])
    invalidate(); toast.success('Attachment removed')
  }
  return (
    <div className="space-y-3">
      {canUpload && (
        <label className={cn('flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-4 text-xs text-muted-foreground hover:bg-muted', busy && 'opacity-60')}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />} Click to attach a file (max {maxMb} MB)
          <input type="file" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
        </label>
      )}
      {isLoading ? <Skeleton className="h-16" /> : !data?.attachments.length ? <p className="text-xs text-muted-foreground">No attachments.</p> : (
        <ul className="divide-y rounded-md border">
          {data.attachments.map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-xs">
              <Paperclip className="size-3.5 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{a.file_name}</span>
              <span className="text-muted-foreground">{(a.file_size / 1024).toFixed(0)} KB · {fmtDateTime(a.created_at)}</span>
              <Button size="icon-sm" variant="ghost" onClick={() => void download(a.file_path)} aria-label="Download"><Download /></Button>
              {canUpload && <Button size="icon-sm" variant="ghost" onClick={() => void remove(a)} aria-label="Remove"><XCircle /></Button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
