import * as React from 'react'
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState, type VisibilityState, type RowSelectionState, type ColumnSizingState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Eye } from 'lucide-react'
import { Badge, Checkbox, EmptyState, Skeleton } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/AuthProvider'
import { fmtDateTime, fmtDuration, fmtRemaining } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { TaskRow } from '@/lib/types'
import { useTaskDrawer } from './TaskDrawerContext'
import { AssigneeCell, CommitmentCell, DescriptionCell, PriorityCell, RemarkCell, StatusCell, type CellPerms } from './InlineCells'

export const COLUMN_LABELS: Record<string, string> = {
  task_code: 'Task ID', task_date: 'Task Date', company_name: 'Company', unit_name: 'Unit / Location', department_name: 'Department',
  task_type_name: 'Task Type', description: 'Task Description', assigned_from_name: 'Assigned From', assigned_to_name: 'Assigned To',
  priority_level: 'Priority', commitment_at: 'Commitment', status_name: 'Status', latest_remark: 'Latest Remark', updated_at: 'Last Updated',
  task_age_minutes: 'Age', remaining_minutes: 'Remaining / Overdue', completed_at: 'Completed On',
}

export function useCellPerms() {
  const { ctx, can } = useAuth()
  return React.useCallback((t: TaskRow): CellPerms => {
    const me = ctx?.employee?.id
    const isAssignee = !!me && t.assigned_to_id === me
    const manage = !!ctx?.is_super_admin || can('task.edit') || (!!me && t.assigned_from_id === me) || t.created_by === ctx?.profile.id
    return {
      canEdit: manage,
      canStatus: manage || isAssignee,
      canReassign: manage && can(t.is_draft ? 'task.assign' : 'task.reassign'),
      canCommit: manage || isAssignee,
      canRemark: manage || isAssignee,
    }
  }, [ctx, can])
}

export function rowTone(t: TaskRow) {
  if (t.is_overdue) return 'bg-red-500/[0.06]'
  if (t.is_due_today) return 'bg-amber-500/[0.07]'
  if (t.status_category === 'completed') return 'bg-emerald-500/[0.05]'
  if (t.status_category === 'cancelled') return 'opacity-60'
  return ''
}

export function RemainingBadge({ t }: { t: TaskRow }) {
  if (t.status_category === 'completed') return <span className="text-xs text-emerald-700 dark:text-emerald-400">{t.completion_delay_minutes != null && t.completion_delay_minutes > 0 ? `Late ${fmtDuration(t.completion_delay_minutes)}` : 'On time'}</span>
  if (t.status_category === 'cancelled' || t.remaining_minutes == null) return <span className="text-muted-foreground">—</span>
  if (t.is_overdue) return <Badge color="#dc2626">{fmtDuration(t.overdue_minutes)} overdue</Badge>
  return <span className={cn('whitespace-nowrap text-xs', t.is_due_today && 'font-medium text-amber-700 dark:text-amber-400')}>{fmtRemaining(t.remaining_minutes)}</span>
}

interface Props {
  rows: TaskRow[]
  loading: boolean
  sorting: SortingState
  onSortingChange: (s: SortingState) => void
  visibility: VisibilityState
  onVisibilityChange: (v: VisibilityState) => void
  sizing: ColumnSizingState
  onSizingChange: (v: ColumnSizingState) => void
  selection: RowSelectionState
  onSelectionChange: (s: RowSelectionState) => void
  density: 'compact' | 'comfortable'
}

export function TaskTable(p: Props) {
  const perms = useCellPerms()
  const { openTask } = useTaskDrawer()

  const columns = React.useMemo<ColumnDef<TaskRow>[]>(() => [
    {
      id: 'select', size: 36, enableSorting: false, enableResizing: false, enableHiding: false,
      header: ({ table }) => <Checkbox aria-label="Select all" checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false} onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)} />,
      cell: ({ row }) => <Checkbox aria-label="Select row" checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} />,
    },
    { accessorKey: 'task_code', size: 150, enableHiding: false, cell: ({ row: { original: t } }) => (
      <button onClick={() => openTask(t.id)} className="font-mono text-xs font-medium text-primary hover:underline cursor-pointer">{t.task_code}</button>
    ) },
    { accessorKey: 'task_date', size: 130, cell: ({ getValue }) => <span className="whitespace-nowrap">{fmtDateTime(getValue() as string)}</span> },
    { accessorKey: 'company_name', size: 140 },
    { accessorKey: 'unit_name', size: 130 },
    { accessorKey: 'department_name', size: 130 },
    { accessorKey: 'task_type_name', size: 130 },
    { accessorKey: 'description', size: 320, cell: ({ row: { original: t } }) => <DescriptionCell t={t} perms={perms(t)} /> },
    { accessorKey: 'assigned_from_name', size: 140 },
    { accessorKey: 'assigned_to_name', size: 150, cell: ({ row: { original: t } }) => <AssigneeCell t={t} perms={perms(t)} /> },
    { accessorKey: 'priority_level', size: 100, cell: ({ row: { original: t } }) => <PriorityCell t={t} perms={perms(t)} /> },
    { accessorKey: 'commitment_at', size: 160, cell: ({ row: { original: t } }) => <CommitmentCell t={t} perms={perms(t)} /> },
    { accessorKey: 'status_name', size: 130, cell: ({ row: { original: t } }) => <StatusCell t={t} perms={perms(t)} /> },
    { accessorKey: 'remaining_minutes', size: 140, cell: ({ row: { original: t } }) => <RemainingBadge t={t} /> },
    { accessorKey: 'latest_remark', size: 240, cell: ({ row: { original: t } }) => <RemarkCell t={t} perms={perms(t)} /> },
    { accessorKey: 'task_age_minutes', size: 80, cell: ({ getValue }) => <span className="whitespace-nowrap">{fmtDuration(getValue() as number)}</span> },
    { accessorKey: 'completed_at', size: 130, cell: ({ getValue }) => <span className="whitespace-nowrap">{fmtDateTime(getValue() as string)}</span> },
    { accessorKey: 'updated_at', size: 150, cell: ({ row: { original: t } }) => (
      <div className="leading-tight"><div className="whitespace-nowrap">{fmtDateTime(t.updated_at)}</div><div className="text-[11px] text-muted-foreground">{t.updated_by_name}</div></div>
    ) },
    { id: 'actions', size: 44, enableSorting: false, enableResizing: false, enableHiding: false, header: '',
      cell: ({ row: { original: t } }) => <Button variant="ghost" size="icon-sm" onClick={() => openTask(t.id)} aria-label={`Open ${t.task_code}`}><Eye /></Button> },
  ], [perms, openTask])

  const table = useReactTable({
    data: p.rows, columns, getRowId: (r) => r.id,
    state: { sorting: p.sorting, columnVisibility: p.visibility, rowSelection: p.selection, columnSizing: p.sizing },
    manualSorting: true, enableMultiSort: true, columnResizeMode: 'onChange',
    onSortingChange: (u) => p.onSortingChange(typeof u === 'function' ? u(p.sorting) : u),
    onColumnVisibilityChange: (u) => p.onVisibilityChange(typeof u === 'function' ? u(p.visibility) : u),
    onRowSelectionChange: (u) => p.onSelectionChange(typeof u === 'function' ? u(p.selection) : u),
    onColumnSizingChange: (u) => p.onSizingChange(typeof u === 'function' ? u(p.sizing) : u),
    getCoreRowModel: getCoreRowModel(),
  })

  const pad = p.density === 'compact' ? 'px-2 py-1.5' : 'px-3 py-2.5'
  const stickyLeft = (id: string) => (id === 'select' ? 'sticky left-0 z-[2]' : id === 'task_code' ? 'sticky left-9 z-[2]' : '')

  return (
    <div className="relative max-h-[calc(100vh-280px)] min-h-64 overflow-auto rounded-lg border bg-card scrollbar-thin">
      <table className="w-full border-separate border-spacing-0 text-xs" style={{ minWidth: table.getTotalSize() }}>
        <thead className="sticky top-0 z-[3]">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted()
                return (
                  <th key={h.id} style={{ width: h.getSize() }} className={cn('relative border-b bg-muted text-left font-semibold text-muted-foreground select-none', pad, stickyLeft(h.column.id))}>
                    {h.column.getCanSort() ? (
                      <button className="flex items-center gap-1 hover:text-foreground cursor-pointer" onClick={h.column.getToggleSortingHandler()}>
                        {COLUMN_LABELS[h.column.id] ?? h.column.id}
                        {sorted === 'asc' ? <ArrowUp className="size-3" /> : sorted === 'desc' ? <ArrowDown className="size-3" /> : <ChevronsUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                    {h.column.getCanResize() && (
                      <div onMouseDown={h.getResizeHandler()} onTouchStart={h.getResizeHandler()} onDoubleClick={() => h.column.resetSize()}
                        className={cn('absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/50', h.column.getIsResizing() && 'bg-primary')} />
                    )}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {p.loading && !p.rows.length ? Array.from({ length: 8 }).map((_, i) => (
            <tr key={i}><td colSpan={columns.length} className="px-3 py-2"><Skeleton className="h-6" /></td></tr>
          )) : table.getRowModel().rows.map((row) => (
            <tr key={row.id} className={cn('group align-top hover:bg-muted/50', rowTone(row.original), row.getIsSelected() && 'bg-primary/[0.07]')}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} style={{ width: cell.column.getSize(), maxWidth: cell.column.getSize() }}
                  className={cn('border-b', pad, stickyLeft(cell.column.id), stickyLeft(cell.column.id) && 'bg-card group-hover:bg-muted')}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext()) ?? <span className="text-muted-foreground">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!p.loading && !p.rows.length && <EmptyState title="No tasks found" description="Adjust the filters or create a new task." />}
    </div>
  )
}

/** Mobile-friendly task cards */
export function TaskCards({ rows, loading }: { rows: TaskRow[]; loading: boolean }) {
  const { openTask } = useTaskDrawer()
  const perms = useCellPerms()
  if (loading && !rows.length) return <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
  if (!rows.length) return <EmptyState title="No tasks found" description="Adjust the filters or create a new task." />
  return (
    <div className="space-y-2">
      {rows.map((t) => (
        <div key={t.id} className={cn('rounded-lg border bg-card p-3', rowTone(t))}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <button onClick={() => openTask(t.id)} className="font-mono text-xs font-semibold text-primary cursor-pointer">{t.task_code}</button>
            <StatusCell t={t} perms={perms(t)} />
          </div>
          <button onClick={() => openTask(t.id)} className="mb-2 line-clamp-3 text-left text-sm cursor-pointer">{t.description}</button>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <span className="text-muted-foreground">Assigned to</span><span className="truncate text-right">{t.assigned_to_name ?? '—'}</span>
            <span className="text-muted-foreground">Commitment</span><span className={cn('text-right', t.is_overdue && 'text-destructive')}>{fmtDateTime(t.commitment_at) || '—'}</span>
            <span className="text-muted-foreground">Priority</span><span className="text-right"><PriorityCell t={t} perms={perms(t)} /></span>
            <span className="text-muted-foreground">Time</span><span className="text-right"><RemainingBadge t={t} /></span>
          </div>
          {t.latest_remark && <p className="mt-2 line-clamp-2 border-t pt-2 text-xs text-muted-foreground">{t.latest_remark}</p>}
        </div>
      ))}
    </div>
  )
}
