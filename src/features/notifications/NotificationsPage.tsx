import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCheck } from 'lucide-react'
import { supabase, errorMessage } from '@/lib/supabase'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, EmptyState, PageHeader, Skeleton, Switch, Tabs, TabsList, TabsTrigger } from '@/components/ui/misc'
import { fmtDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useTaskDrawer } from '@/features/tasks/TaskDrawerContext'
import { markRead, useNotifications } from './api'

export function NotificationsPage() {
  const [tab, setTab] = React.useState<'all' | 'unread'>('all')
  const { data, isLoading } = useNotifications(200, tab === 'unread')
  const qc = useQueryClient()
  const { openTask } = useTaskDrawer()
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] })
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <PageHeader title="Notifications" description="Assignment, due-date, review and status alerts" actions={<>
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'all' | 'unread')}><TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unread">Unread</TabsTrigger></TabsList></Tabs>
          <Button variant="outline" size="sm" onClick={async () => { await markRead(); void refresh() }}><CheckCheck />Mark all read</Button>
        </>} />
        <Card>
          {isLoading ? <div className="p-4"><Skeleton className="h-40" /></div> : !data?.items.length ? <EmptyState title="No notifications" /> : (
            <ul className="divide-y">{data.items.map((n) => (
              <li key={n.id}>
                <button className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted cursor-pointer', !n.is_read && 'bg-primary/5')}
                  onClick={async () => { if (!n.is_read) { await markRead([n.id]); void refresh() } if (n.task_id) openTask(n.task_id) }}>
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.is_read ? 'bg-transparent' : 'bg-primary')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.message && <p className="text-xs text-muted-foreground">{n.message}</p>}
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{fmtDateTime(n.created_at)}</span>
                </button>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
      <Preferences />
    </div>
  )
}

interface Prefs { in_app_enabled: boolean; email_enabled: boolean; teams_enabled: boolean; whatsapp_enabled: boolean; remind_before_hours: number[]; remind_at_deadline: boolean; daily_overdue_reminder: boolean }

function Preferences() {
  const { session } = useAuth()
  const uid = session!.user.id
  const { data, refetch } = useQuery({
    queryKey: ['notification-prefs', uid],
    queryFn: async () => {
      const { data, error } = await supabase.from('notification_preferences').select('*').eq('user_id', uid).maybeSingle()
      if (error) throw error
      return (data ?? { in_app_enabled: true, email_enabled: false, teams_enabled: false, whatsapp_enabled: false, remind_before_hours: [24, 1], remind_at_deadline: true, daily_overdue_reminder: true }) as Prefs
    },
  })
  const save = async (patch: Partial<Prefs>) => {
    const { error } = await supabase.from('notification_preferences').upsert({ user_id: uid, ...data, ...patch })
    if (error) toast.error(errorMessage(error)); else { toast.success('Preferences saved'); void refetch() }
  }
  if (!data) return <Skeleton className="h-64" />
  const hours = new Set(data.remind_before_hours ?? [])
  const toggleHour = (h: number) => { const s = new Set(hours); if (s.has(h)) s.delete(h); else s.add(h); void save({ remind_before_hours: [...s].sort((a, b) => b - a) }) }
  return (
    <Card className="h-fit">
      <CardHeader title="Reminder preferences" description="Reminders are generated automatically every 5 minutes" />
      <div className="divide-y px-4">
        <Row label="In-app notifications" checked={data.in_app_enabled} onChange={(v) => void save({ in_app_enabled: v })} />
        <Row label="Remind 24 hours before commitment" checked={hours.has(24)} onChange={() => toggleHour(24)} />
        <Row label="Remind 1 hour before commitment" checked={hours.has(1)} onChange={() => toggleHour(1)} />
        <Row label="Remind at deadline" checked={data.remind_at_deadline} onChange={(v) => void save({ remind_at_deadline: v })} />
        <Row label="Daily overdue reminder" checked={data.daily_overdue_reminder} onChange={(v) => void save({ daily_overdue_reminder: v })} />
        <Row label="Email" note="Requires email provider configuration" checked={data.email_enabled} onChange={(v) => void save({ email_enabled: v })} />
        <Row label="Microsoft Teams" note="Future integration" checked={data.teams_enabled} onChange={(v) => void save({ teams_enabled: v })} />
        <Row label="WhatsApp" note="Future integration" checked={data.whatsapp_enabled} onChange={(v) => void save({ whatsapp_enabled: v })} />
      </div>
    </Card>
  )
}

function Row({ label, checked, onChange, note }: { label: string; checked: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2 text-sm"><span>{label}{note && <span className="block text-[11px] text-muted-foreground">{note}</span>}</span><Switch checked={checked} onCheckedChange={onChange} /></label>
  )
}
