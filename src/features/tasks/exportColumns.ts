import type { ExportColumn } from '@/lib/excel'
import type { TaskRow } from '@/lib/types'
import { fmtDateTime, fmtDuration } from '@/lib/format'

export const TASK_EXPORT_COLUMNS: ExportColumn<TaskRow>[] = [
  { header: 'Task ID', value: (t) => t.task_code },
  { header: 'Task Date', value: (t) => fmtDateTime(t.task_date) },
  { header: 'Company', value: (t) => t.company_name },
  { header: 'Unit / Location', value: (t) => t.unit_name },
  { header: 'Department', value: (t) => t.department_name },
  { header: 'Task Type', value: (t) => t.task_type_name },
  { header: 'Task Description', value: (t) => t.description },
  { header: 'Assigned From', value: (t) => t.assigned_from_name },
  { header: 'Assigned To', value: (t) => t.assigned_to_name },
  { header: 'Priority', value: (t) => t.priority_name },
  { header: 'Original Commitment', value: (t) => fmtDateTime(t.original_commitment_at) },
  { header: 'Commitment Date', value: (t) => fmtDateTime(t.commitment_at) },
  { header: 'Status', value: (t) => (t.is_draft ? 'Draft' : t.status_name) },
  { header: 'Overdue', value: (t) => (t.is_overdue ? 'Yes' : 'No') },
  { header: 'Overdue Duration', value: (t) => (t.is_overdue ? fmtDuration(t.overdue_minutes) : '') },
  { header: 'Commitment Revisions', value: (t) => t.commitment_revision_count },
  { header: 'Latest Remark', value: (t) => t.latest_remark },
  { header: 'Completed On', value: (t) => fmtDateTime(t.completed_at) },
  { header: 'Last Updated By', value: (t) => t.updated_by_name },
  { header: 'Last Updated On', value: (t) => fmtDateTime(t.updated_at) },
]
