import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay'
import { cn } from '@/lib/utils'
import { useTaskDrawer } from '@/features/tasks/TaskDrawerContext'
import { markRead, useNotifications, useUnreadCount } from './api'

export function NotificationBell() {
  const { data: unread = 0 } = useUnreadCount()
  const { data } = useNotifications(15)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { openTask } = useTaskDrawer()
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative" aria-label={`Notifications (${unread} unread)`}>
          <Bell />
          {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="xs" disabled={!unread} onClick={async () => { await markRead(); void refresh() }}><CheckCheck />Mark all read</Button>
        </div>
        <ul className="max-h-96 overflow-y-auto scrollbar-thin">
          {!data?.items.length && <li className="px-3 py-8 text-center text-xs text-muted-foreground">You're all caught up.</li>}
          {data?.items.map((n) => (
            <li key={n.id}>
              <button className={cn('w-full border-b px-3 py-2 text-left hover:bg-muted cursor-pointer', !n.is_read && 'bg-primary/5')}
                onClick={async () => { if (!n.is_read) { await markRead([n.id]); void refresh() } if (n.task_id) openTask(n.task_id) }}>
                <div className="flex items-start gap-2">
                  {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
                  <div className="min-w-0">
                    <p className="text-xs font-medium">{n.title}</p>
                    {n.message && <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>}
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</p>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
        <button className="w-full py-2 text-center text-xs text-primary hover:bg-muted cursor-pointer" onClick={() => navigate('/notifications')}>View all notifications</button>
      </PopoverContent>
    </Popover>
  )
}
