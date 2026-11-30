import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { AlarmClock, CheckCircle2, ClipboardCheck, ListTodo, PauseCircle, PlayCircle, Target, TrendingUp, CalendarClock, XCircle, UserCheck, CircleDashed } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import { Badge, Card, CardHeader, EmptyState, PageHeader, Skeleton, Tabs, TabsList, TabsTrigger } from '@/components/ui/misc'
import { CompanySelect, DepartmentSelect, EmployeeSelect, UnitSelect } from '@/features/tasks/fields'
import { Input, Label } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { fmtDateTime, fromLocalInput, toLocalInput } from '@/lib/format'
import { useTaskDrawer } from '@/features/tasks/TaskDrawerContext'

interface Metrics {
  summary: Record<string, number>
  status_distribution: { name: string; color: string; value: number }[]
  priority_distribution: { name: string; color: string; value: number }[]
  overdue_aging: { name: string; value: number }[]
  daily_trend: { day: string; created: number; completed: number }[]
  weekly_trend: { period: string; completed: number; on_time: number }[]
  monthly_trend: { period: string; completed: number; on_time: number }[]
  employee_performance: { id: string; name: string; total: number; completed: number; pending: number; overdue: number; on_time_rate: number | null }[]
  department_performance: { name: string; total: number; completed: number; pending: number; overdue: number }[]
  upcoming: { id: string; task_code: string; description: string; assigned_to_name: string; commitment_at: string; status_name: string; status_color: string; priority_name: string; priority_color: string }[]
}

type View = 'executive' | 'department' | 'employee'

export function DashboardPage() {
  const { can, ctx } = useAuth()
  const navigate = useNavigate()
  const { openTask } = useTaskDrawer()
  const team = can('dashboard.team') || !!ctx?.is_super_admin
  const [view, setView] = React.useState<View>(team ? 'executive' : 'employee')
  const [f, setF] = React.useState<Record<string, string | undefined>>({})
  const filters = React.useMemo(() => {
    const p: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
    if (view === 'employee') { p.mine = !p.employee_id; }
    if (view === 'department' && !p.department_id && ctx?.employee?.department_id) p.department_id = ctx.employee.department_id
    return p
  }, [f, view, ctx])

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', filters],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_metrics', { p_filters: filters })
      if (error) throw error
      return data as Metrics
    },
  })
  const s = data?.summary ?? {}
  const go = (q: string) => navigate(q)

  const kpis = [
    { label: 'Total tasks', value: s.total, icon: ListTodo, color: '#2563eb', to: '/tasks' },
    { label: 'Not started', value: s.not_started, icon: CircleDashed, color: '#64748b', to: '/tasks' },
    { label: 'In progress', value: s.in_progress, icon: PlayCircle, color: '#0ea5e9', to: '/tasks' },
    { label: 'On hold', value: s.on_hold, icon: PauseCircle, color: '#f59e0b', to: '/tasks' },
    { label: 'Pending review', value: s.pending_review, icon: ClipboardCheck, color: '#7c3aed', to: '/review' },
    { label: 'Completed', value: s.completed, icon: CheckCircle2, color: '#16a34a', to: '/tasks' },
    { label: 'Overdue', value: s.overdue, icon: AlarmClock, color: '#dc2626', to: '/overdue' },
    { label: 'Due today', value: s.due_today, icon: CalendarClock, color: '#ea580c', to: '/tasks' },
    { label: 'Cancelled', value: s.cancelled, icon: XCircle, color: '#475569', to: '/tasks' },
    { label: 'Assigned to me', value: s.assigned_to_me, icon: UserCheck, color: '#0891b2', to: '/my-tasks' },
    { label: 'Completion rate', value: s.completion_rate, suffix: '%', icon: Target, color: '#16a34a' },
    { label: 'On-time (original)', value: s.on_time_rate, suffix: '%', icon: TrendingUp, color: '#2563eb', hint: 'Completed on or before the original commitment' },
    { label: 'On-time (revised)', value: s.on_time_rate_revised, suffix: '%', icon: TrendingUp, color: '#7c3aed', hint: 'Completed on or before the latest revised commitment' },
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Dashboard" description="Live task performance across your access scope" actions={team && (
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="executive">Executive</TabsTrigger>
            <TabsTrigger value="department">Department</TabsTrigger>
            <TabsTrigger value="employee">My dashboard</TabsTrigger>
          </TabsList>
        </Tabs>
      )} />

      <Card className="flex flex-wrap items-end gap-3 p-3">
        {team && view !== 'employee' && <>
          <div className="w-44 space-y-1"><Label>Company</Label><CompanySelect placeholder="All" value={f.company_id} onChange={(v) => setF({ ...f, company_id: v, unit_id: undefined, department_id: undefined })} /></div>
          <div className="w-44 space-y-1"><Label>Unit</Label><UnitSelect placeholder="All" companyId={f.company_id} value={f.unit_id} onChange={(v) => setF({ ...f, unit_id: v })} /></div>
          <div className="w-44 space-y-1"><Label>Department</Label><DepartmentSelect placeholder={view === 'department' ? 'My department' : 'All'} companyId={f.company_id} unitId={f.unit_id} value={f.department_id} onChange={(v) => setF({ ...f, department_id: v })} /></div>
          <div className="w-48 space-y-1"><Label>Employee</Label><EmployeeSelect placeholder="All" companyId={f.company_id} value={f.employee_id} onChange={(v) => setF({ ...f, employee_id: v })} /></div>
        </>}
        <div className="w-48 space-y-1"><Label>Task date from</Label><Input type="datetime-local" value={toLocalInput(f.date_from)} onChange={(e) => setF({ ...f, date_from: fromLocalInput(e.target.value) ?? undefined })} /></div>
        <div className="w-48 space-y-1"><Label>Task date to</Label><Input type="datetime-local" value={toLocalInput(f.date_to)} onChange={(e) => setF({ ...f, date_to: fromLocalInput(e.target.value) ?? undefined })} /></div>
        {Object.values(f).some(Boolean) && <Button variant="ghost" size="sm" onClick={() => setF({})}>Reset</Button>}
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-7">
        {kpis.map((k) => (
          <button key={k.label} onClick={() => k.to && go(k.to)} title={k.hint} disabled={!k.to}
            className="flex items-center gap-3 rounded-lg border bg-card p-3 text-left transition hover:shadow-sm enabled:cursor-pointer enabled:hover:border-primary/40">
            <div className="rounded-md p-2" style={{ backgroundColor: `${k.color}1a`, color: k.color }}><k.icon className="size-5" /></div>
            <div className="min-w-0">
              <p className="truncate text-[11px] text-muted-foreground">{k.label}</p>
              {isLoading ? <Skeleton className="mt-1 h-5 w-12" /> : <p className="text-lg font-semibold leading-tight">{k.value ?? (k.suffix ? '—' : 0)}{k.value != null && k.suffix}</p>}
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <ChartCard title="Status distribution" loading={isLoading} empty={!data?.status_distribution.some((d) => d.value)}>
          <PieChart>
            <Pie data={data?.status_distribution.filter((d) => d.value)} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
              {data?.status_distribution.filter((d) => d.value).map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
          </PieChart>
        </ChartCard>
        <ChartCard title="Priority distribution" loading={isLoading} empty={!data?.priority_distribution.some((d) => d.value)}>
          <BarChart data={data?.priority_distribution}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip />
            <Bar dataKey="value" name="Tasks" radius={[4, 4, 0, 0]}>{data?.priority_distribution.map((d) => <Cell key={d.name} fill={d.color} />)}</Bar>
          </BarChart>
        </ChartCard>
        <ChartCard title="Overdue aging" loading={isLoading} empty={!data?.overdue_aging.some((d) => d.value)}>
          <BarChart data={data?.overdue_aging}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip />
            <Bar dataKey="value" name="Overdue tasks" fill="#dc2626" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Daily trend (last 30 days)" loading={isLoading} className="xl:col-span-2">
          <LineChart data={data?.daily_trend.map((d) => ({ ...d, day: d.day.slice(5) }))}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Line type="monotone" dataKey="created" name="Created" stroke="#2563eb" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="completed" name="Completed" stroke="#16a34a" strokeWidth={2} dot={false} />
          </LineChart>
        </ChartCard>
        <ChartCard title="Weekly completion vs on-time" loading={isLoading}>
          <BarChart data={data?.weekly_trend.map((d) => ({ ...d, period: d.period.slice(5) }))}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="completed" name="Completed" fill="#93c5fd" radius={[4, 4, 0, 0]} /><Bar dataKey="on_time" name="On time" fill="#16a34a" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartCard>
        {view !== 'employee' && <>
          <ChartCard title="Employee performance" loading={isLoading} className="xl:col-span-2" empty={!data?.employee_performance.length}>
            <BarChart data={data?.employee_performance.slice(0, 12)}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={10} interval={0} angle={-20} textAnchor="end" height={50} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="completed" stackId="a" name="Completed" fill="#16a34a" /><Bar dataKey="pending" stackId="a" name="Pending" fill="#60a5fa" /><Bar dataKey="overdue" name="Overdue" fill="#dc2626" />
            </BarChart>
          </ChartCard>
          <ChartCard title="Department performance" loading={isLoading} empty={!data?.department_performance.length}>
            <BarChart data={data?.department_performance} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} fontSize={11} /><YAxis type="category" dataKey="name" fontSize={11} width={90} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="completed" stackId="a" name="Completed" fill="#16a34a" /><Bar dataKey="pending" stackId="a" name="Pending" fill="#60a5fa" /><Bar dataKey="overdue" name="Overdue" fill="#dc2626" />
            </BarChart>
          </ChartCard>
        </>}
        <ChartCard title="Monthly trend" loading={isLoading}>
          <BarChart data={data?.monthly_trend}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><RTooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="completed" name="Completed" fill="#93c5fd" radius={[4, 4, 0, 0]} /><Bar dataKey="on_time" name="On time" fill="#2563eb" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartCard>
        <Card className={view === 'employee' ? 'xl:col-span-2' : 'xl:col-span-2'}>
          <CardHeader title="Upcoming commitments" description="Open tasks due next" />
          {isLoading ? <div className="p-4"><Skeleton className="h-32" /></div> : !data?.upcoming.length ? <EmptyState title="No upcoming commitments" /> : (
            <ul className="divide-y">
              {data.upcoming.map((u) => (
                <li key={u.id}>
                  <button onClick={() => openTask(u.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left text-xs hover:bg-muted cursor-pointer">
                    <span className="font-mono font-medium text-primary">{u.task_code}</span>
                    <span className="min-w-40 flex-1 truncate">{u.description}</span>
                    <span className="text-muted-foreground">{u.assigned_to_name}</span>
                    <Badge color={u.priority_color}>{u.priority_name}</Badge>
                    <span className="whitespace-nowrap font-medium">{fmtDateTime(u.commitment_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

function ChartCard({ title, loading, empty, className, children }: { title: string; loading: boolean; empty?: boolean; className?: string; children: React.ReactElement }) {
  return (
    <Card className={className}>
      <CardHeader title={title} />
      <div className="h-64 p-3">
        {loading ? <Skeleton className="h-full" /> : empty ? <EmptyState title="No data for the selected filters" /> : <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>}
      </div>
    </Card>
  )
}
