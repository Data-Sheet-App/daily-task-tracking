import * as React from 'react'
import { toast } from 'sonner'
import { supabase, errorMessage } from '@/lib/supabase'
import { Badge } from '@/components/ui/misc'
import { Textarea, Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay'
import { useConfirm } from '@/components/ui/confirm'
import { usePriorities, useSettings, useStatuses } from '@/lib/lookups'
import { fmtDateTime, fromLocalInput, toLocalInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { TaskRow } from '@/lib/types'
import { useInvalidateTasks, isClosed } from './api'
import { AssigneeSelect } from './fields'

export interface CellPerms { canEdit: boolean; canStatus: boolean; canReassign: boolean; canCommit: boolean; canRemark: boolean }

function useSave() {
  const invalidate = useInvalidateTasks()
  return async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) { toast.error(errorMessage(error)); return false }
    toast.success(ok); invalidate(); return true
  }
}

const editableCls = 'cursor-pointer rounded px-1 -mx-1 hover:bg-primary/5 hover:ring-1 hover:ring-primary/30'

export function StatusCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const { data: statuses = [] } = useStatuses()
  const { data: settings } = useSettings()
  const save = useSave()
  const confirm = useConfirm()
  const [open, setOpen] = React.useState(false)
  const badge = <Badge color={t.is_draft ? '#94a3b8' : t.status_color}>{t.is_draft ? 'Draft' : t.status_name}</Badge>
  if (!perms.canStatus || t.is_draft) return badge
  const reviewable = t.requires_review && settings?.review_required !== false
  const options = statuses.filter((s) => s.is_active && s.id !== t.status_id && (reviewable || s.status_category !== 'review') && (
    isClosed(t) ? s.status_code === 'REOPENED' : s.status_code !== 'REOPENED'))
  const pick = async (id: string) => {
    setOpen(false)
    const st = statuses.find((s) => s.id === id)!
    let reason: string | null = null
    if (['CANCELLED', 'REOPENED', 'ON_HOLD', 'COMPLETED'].includes(st.status_code)) {
      const required = st.status_code === 'CANCELLED' || st.status_code === 'REOPENED'
      const r = await confirm({ title: `${t.task_code}: change status to ${st.status_name}`, reasonLabel: 'Reason / remark', reasonRequired: required, confirmText: 'Update', destructive: st.status_code === 'CANCELLED' })
      if (!r.ok) return
      reason = r.reason || null
    }
    await save('change_task_status', { p_task_id: t.id, p_status_id: id, p_reason: reason }, `${t.task_code}: ${st.status_name}`)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button className="cursor-pointer" aria-label="Change status">{badge}</button></PopoverTrigger>
      <PopoverContent className="w-48 p-1">
        {options.map((s) => (
          <button key={s.id} onClick={() => void pick(s.id)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted cursor-pointer">
            <span className="size-2 rounded-full" style={{ backgroundColor: s.display_color }} />{s.status_name}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

export function PriorityCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const { data: priorities = [] } = usePriorities()
  const save = useSave()
  const [open, setOpen] = React.useState(false)
  const badge = t.priority_name ? <Badge color={t.priority_color}>{t.priority_name}</Badge> : <span className="text-muted-foreground">—</span>
  if (!perms.canEdit || isClosed(t)) return badge
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button className="cursor-pointer" aria-label="Change priority">{badge}</button></PopoverTrigger>
      <PopoverContent className="w-40 p-1">
        {priorities.filter((p) => p.is_active).map((p) => (
          <button key={p.id} onClick={() => { setOpen(false); void save('update_task', { p_task_id: t.id, p_changes: { priority_id: p.id } }, `${t.task_code}: priority ${p.priority_name}`) }}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted cursor-pointer">
            <span className="size-2 rounded-full" style={{ backgroundColor: p.display_color }} />{p.priority_name}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

export function DescriptionCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const [editing, setEditing] = React.useState(false)
  const [val, setVal] = React.useState(t.description)
  const save = useSave()
  React.useEffect(() => setVal(t.description), [t.description])
  if (!editing || !perms.canEdit || isClosed(t)) {
    return (
      <div className={cn('whitespace-pre-wrap break-words leading-snug', perms.canEdit && !isClosed(t) && editableCls)} title={perms.canEdit ? 'Double-click to edit' : undefined}
        onDoubleClick={() => perms.canEdit && !isClosed(t) && setEditing(true)}>{t.description}</div>
    )
  }
  const commit = async () => {
    if (val.trim() && val.trim() !== t.description) await save('update_task', { p_task_id: t.id, p_changes: { description: val.trim() }, p_expected_updated_at: t.updated_at }, `${t.task_code} updated`)
    setEditing(false)
  }
  return (
    <Textarea autoFocus value={val} onChange={(e) => setVal(e.target.value)} onBlur={() => void commit()} className="min-w-64 text-xs"
      onKeyDown={(e) => { if (e.key === 'Escape') { setVal(t.description); setEditing(false) } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void commit() } }} />
  )
}

export function AssigneeCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const [open, setOpen] = React.useState(false)
  const save = useSave()
  const label = t.assigned_to_name ? <span className="whitespace-nowrap">{t.assigned_to_name}</span> : <span className="text-muted-foreground">Unassigned</span>
  if (!perms.canReassign || isClosed(t)) return label
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button className={cn('text-left', editableCls)}>{label}</button></PopoverTrigger>
      <PopoverContent className="w-72">
        <p className="mb-1.5 text-xs font-medium">Reassign {t.task_code}</p>
        <AssigneeSelect companyId={t.company_id} value={t.assigned_to_id} onChange={(v) => {
          if (!v || v === t.assigned_to_id) return
          setOpen(false)
          void save('update_task', { p_task_id: t.id, p_changes: { assigned_to_id: v } }, `${t.task_code} reassigned`)
        }} />
      </PopoverContent>
    </Popover>
  )
}

export function CommitmentCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const [open, setOpen] = React.useState(false)
  const [val, setVal] = React.useState(toLocalInput(t.commitment_at))
  const [reason, setReason] = React.useState('')
  const [err, setErr] = React.useState<string | null>(null)
  const save = useSave()
  const display = (
    <span className={cn('whitespace-nowrap', t.is_overdue && 'font-medium text-destructive')}>
      {fmtDateTime(t.commitment_at) || '—'}
      {t.commitment_revision_count > 0 && <span className="ml-1 rounded bg-amber-500/15 px-1 text-[10px] text-amber-700 dark:text-amber-400" title={`Original: ${fmtDateTime(t.original_commitment_at)}`}>R{t.commitment_revision_count}</span>}
    </span>
  )
  if (!perms.canCommit || isClosed(t)) return display
  const submit = async () => {
    if (!val) { setErr('Commitment date is required.'); return }
    if (!t.is_draft && !reason.trim()) { setErr('A reason is required to revise the commitment.'); return }
    const ok = await save('update_task', { p_task_id: t.id, p_changes: { commitment_at: fromLocalInput(val) }, p_reason: reason.trim() || null }, `${t.task_code}: commitment revised`)
    if (ok) { setOpen(false); setReason('') }
  }
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); setErr(null); setVal(toLocalInput(t.commitment_at)) }}>
      <PopoverTrigger asChild><button className={cn('text-left', editableCls)}>{display}</button></PopoverTrigger>
      <PopoverContent className="w-72 space-y-2">
        <p className="text-xs font-medium">Revise commitment · {t.task_code}</p>
        {t.original_commitment_at && <p className="text-[11px] text-muted-foreground">Original: {fmtDateTime(t.original_commitment_at)}</p>}
        <Input type="datetime-local" value={val} min={toLocalInput(t.task_date)} onChange={(e) => { setVal(e.target.value); setErr(null) }} />
        {!t.is_draft && <Textarea value={reason} placeholder="Reason for revision *" onChange={(e) => { setReason(e.target.value); setErr(null) }} />}
        {err && <p className="text-xs text-destructive">{err}</p>}
        <div className="flex justify-end"><Button size="xs" onClick={() => void submit()}>Save</Button></div>
      </PopoverContent>
    </Popover>
  )
}

export function RemarkCell({ t, perms }: { t: TaskRow; perms: CellPerms }) {
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState('')
  const save = useSave()
  const display = <div className="line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground" title={t.latest_remark ?? ''}>{t.latest_remark || '—'}</div>
  if (!perms.canRemark) return display
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button className={cn('w-full text-left', editableCls)}>{display}</button></PopoverTrigger>
      <PopoverContent className="w-80 space-y-2">
        <p className="text-xs font-medium">Add remark · {t.task_code}</p>
        <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Progress update (appended to history)" />
        <div className="flex justify-end">
          <Button size="xs" disabled={!text.trim()} onClick={async () => {
            if (await save('add_task_remark', { p_task_id: t.id, p_text: text.trim() }, 'Remark added')) { setText(''); setOpen(false) }
          }}>Add remark</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
