import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase, errorMessage } from '@/lib/supabase'
import type { TaskRow } from '@/lib/types'

export interface TaskFilters {
  q?: string
  company_id?: string
  unit_id?: string
  department_id?: string
  task_type_id?: string
  priority_id?: string
  status_ids?: string[]
  assigned_to_id?: string
  assigned_from_id?: string
  mine?: boolean
  overdue?: boolean
  due_today?: boolean
  pending_review?: boolean
  drafts?: boolean
  hide_closed?: boolean
  date_field?: 'task_date' | 'commitment_at' | 'completed_at'
  date_from?: string
  date_to?: string
}

export interface TaskQuery { filters: TaskFilters; page: number; pageSize: number; sort: { id: string; desc: boolean }[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyTaskFilters(q: any, f: TaskFilters, myEmployeeId?: string | null) {
  if (f.q) {
    const term = f.q.trim().toLowerCase().replace(/[%,()]/g, ' ')
    if (term) q = q.ilike('search_text', `%${term}%`)
  }
  for (const k of ['company_id', 'unit_id', 'department_id', 'task_type_id', 'priority_id', 'assigned_to_id', 'assigned_from_id'] as const) {
    if (f[k]) q = q.eq(k, f[k])
  }
  if (f.status_ids?.length) q = q.in('status_id', f.status_ids)
  if (f.mine && myEmployeeId) q = q.eq('assigned_to_id', myEmployeeId)
  if (f.overdue) q = q.eq('is_overdue', true)
  if (f.due_today) q = q.eq('is_due_today', true)
  if (f.pending_review) q = q.eq('status_category', 'review')
  if (f.drafts) q = q.eq('is_draft', true)
  if (f.hide_closed) q = q.in('status_category', ['open', 'review'])
  const df = f.date_field ?? 'task_date'
  if (f.date_from) q = q.gte(df, f.date_from)
  if (f.date_to) q = q.lt(df, f.date_to)
  return q
}

export function useTasks(query: TaskQuery, myEmployeeId?: string | null) {
  return useQuery({
    queryKey: ['tasks', query, myEmployeeId],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('v_tasks').select('*', { count: 'exact' })
      q = applyTaskFilters(q, query.filters, myEmployeeId)
      const sorts = query.sort.length ? query.sort : [{ id: 'task_date', desc: true }]
      for (const s of sorts) q = q.order(s.id, { ascending: !s.desc, nullsFirst: false })
      q = q.order('task_code', { ascending: false })
      const from = query.page * query.pageSize
      q = q.range(from, from + query.pageSize - 1)
      const { data, error, count } = await q
      if (error) throw error
      return { rows: (data ?? []) as TaskRow[], total: count ?? 0 }
    },
  })
}

/** Fetches every row matching filters (in batches), used for exports */
export async function fetchAllTasks(filters: TaskFilters, myEmployeeId?: string | null): Promise<TaskRow[]> {
  const out: TaskRow[] = []
  for (let from = 0; ; from += 1000) {
    let q = supabase.from('v_tasks').select('*')
    q = applyTaskFilters(q, filters, myEmployeeId).order('task_date', { ascending: false }).range(from, from + 999)
    const { data, error } = await q
    if (error) throw error
    out.push(...((data ?? []) as TaskRow[]))
    if (!data || data.length < 1000) break
  }
  return out
}

export function useTask(id?: string | null) {
  return useQuery({
    queryKey: ['task', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_tasks').select('*').eq('id', id!).maybeSingle()
      if (error) throw error
      return data as TaskRow | null
    },
  })
}

export function useTaskTimeline(id?: string | null) {
  return useQuery({
    queryKey: ['task-timeline', id],
    enabled: !!id,
    queryFn: async () => {
      const [c, a, m, f] = await Promise.all([
        supabase.from('v_task_comments').select('*').eq('task_id', id!).order('created_at', { ascending: false }),
        supabase.from('v_task_activity').select('*').eq('task_id', id!).order('created_at', { ascending: false }),
        supabase.from('v_task_commitments').select('*').eq('task_id', id!).order('created_at', { ascending: false }),
        supabase.from('task_attachments').select('*').eq('task_id', id!).order('created_at', { ascending: false }),
      ])
      for (const r of [c, a, m, f]) if (r.error) throw r.error
      return {
        comments: (c.data ?? []) as { id: string; comment_text: string; comment_type: string; created_at: string; employee_name: string | null; designation: string | null }[],
        activity: (a.data ?? []) as { id: string; action: string; field_name: string | null; old_value: string | null; new_value: string | null; created_at: string; employee_name: string | null; details: Record<string, unknown> }[],
        commitments: (m.data ?? []) as { id: string; old_commitment_at: string | null; new_commitment_at: string; reason: string | null; created_at: string; employee_name: string | null }[],
        attachments: (f.data ?? []) as { id: string; file_path: string; file_name: string; file_size: number; mime_type: string | null; created_at: string }[],
      }
    },
  })
}

export function useInvalidateTasks() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['tasks'] })
    void qc.invalidateQueries({ queryKey: ['task'] })
    void qc.invalidateQueries({ queryKey: ['task-timeline'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    void qc.invalidateQueries({ queryKey: ['notifications'] })
  }
}

/** Generic mutation wrapper around a task RPC that shows toasts and refreshes caches */
export function useTaskRpc<A extends Record<string, unknown>>(fn: string, successMsg?: string | ((data: unknown) => string)) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (args: A) => {
      const { data, error } = await supabase.rpc(fn, args)
      if (error) throw error
      return data as unknown
    },
    onSuccess: (data) => {
      invalidate()
      const msg = typeof successMsg === 'function' ? successMsg(data) : successMsg
      if (msg) toast.success(msg)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
}

export const STATUS_CODES = {
  NOT_STARTED: 'NOT_STARTED', IN_PROGRESS: 'IN_PROGRESS', ON_HOLD: 'ON_HOLD', PENDING_REVIEW: 'PENDING_REVIEW',
  COMPLETED: 'COMPLETED', REOPENED: 'REOPENED', CANCELLED: 'CANCELLED',
} as const

export const isClosed = (t: Pick<TaskRow, 'status_category'>) => t.status_category === 'completed' || t.status_category === 'cancelled'
