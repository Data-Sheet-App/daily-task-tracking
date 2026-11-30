import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import type { Notification } from '@/lib/types'
import { useAuth } from '@/auth/AuthProvider'

export function useNotifications(limit = 30, unreadOnly = false) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['notifications', limit, unreadOnly, session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      let q = supabase.from('notifications').select('*', { count: 'exact' }).eq('user_id', session!.user.id).order('created_at', { ascending: false }).limit(limit)
      if (unreadOnly) q = q.eq('is_read', false)
      const { data, error, count } = await q
      if (error) throw error
      return { items: (data ?? []) as Notification[], count: count ?? 0 }
    },
  })
}

export function useUnreadCount() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['notifications', 'unread-count', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', session!.user.id).eq('is_read', false)
      if (error) throw error
      return count ?? 0
    },
  })
}

export async function markRead(ids?: string[]) {
  await supabase.rpc('mark_notifications_read', { p_ids: ids ?? null })
}

/** Subscribes to realtime changes on tasks and the user's notifications and refreshes cached queries */
export function useRealtimeSync() {
  const { session } = useAuth()
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!session) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refreshTasks = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['tasks'] })
        void qc.invalidateQueries({ queryKey: ['task'] })
        void qc.invalidateQueries({ queryKey: ['task-timeline'] })
        void qc.invalidateQueries({ queryKey: ['dashboard'] })
      }, 600)
    }
    const ch = supabase.channel('app-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, refreshTasks)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_comments' }, refreshTasks)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` }, (p) => {
        const n = p.new as Notification
        toast(n.title, { description: n.message ?? undefined })
        void qc.invalidateQueries({ queryKey: ['notifications'] })
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` }, () => {
        void qc.invalidateQueries({ queryKey: ['notifications'] })
      })
      .subscribe()
    return () => { clearTimeout(timer); void supabase.removeChannel(ch) }
  }, [session, qc])
}
