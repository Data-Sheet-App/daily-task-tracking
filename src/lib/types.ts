export interface Company { id: string; company_code: string; company_name: string; is_active: boolean; display_order: number }
export interface Unit { id: string; company_id: string; unit_code: string; unit_name: string; location: string | null; is_active: boolean; display_order: number }
export interface Designation { id: string; designation_code: string; designation_name: string; is_active: boolean; display_order: number }
export interface Department { id: string; department_code: string; department_name: string; is_active: boolean; display_order: number }
export interface DeptUnitMapping { id: string; department_id: string; company_id: string; unit_id: string | null; is_active: boolean }
export interface Employee {
  id: string; employee_code: string; employee_name: string; company_id: string; unit_id: string | null; department_id: string | null
  designation: string | null; reporting_manager_id: string | null; email: string | null; mobile_number: string | null; user_id: string | null
  is_active: boolean; display_order: number
}
export interface TaskType { id: string; task_type_name: string; description: string | null; is_active: boolean; display_order: number }
export interface Priority { id: string; priority_name: string; priority_level: number; display_color: string; is_active: boolean; display_order: number }
export interface TaskStatus { id: string; status_code: string; status_name: string; display_color: string; status_category: 'open' | 'review' | 'completed' | 'cancelled'; is_active: boolean; display_order: number }

export interface TaskRow {
  id: string; task_code: string; task_date: string; company_id: string; unit_id: string | null; department_id: string | null
  task_type_id: string | null; description: string; assigned_from_id: string | null; assigned_to_id: string | null; priority_id: string | null
  original_commitment_at: string | null; commitment_at: string | null; status_id: string; is_draft: boolean; requires_review: boolean
  latest_remark: string | null; assigned_at: string | null; started_at: string | null; submitted_at: string | null; completed_at: string | null
  cancelled_at: string | null; reopened_count: number; commitment_revision_count: number
  created_at: string; created_by: string | null; updated_at: string; updated_by: string | null
  company_name: string; company_code: string; unit_name: string | null; unit_code: string | null; department_name: string | null; department_code: string | null
  task_type_name: string | null; assigned_from_name: string | null; assigned_from_code: string | null; assigned_to_name: string | null; assigned_to_code: string | null
  assigned_to_designation: string | null; assigned_to_user_id: string | null; assigned_to_manager_id: string | null
  priority_name: string | null; priority_color: string | null; priority_level: number | null
  status_code: string; status_name: string; status_color: string; status_category: TaskStatus['status_category']
  created_by_name: string | null; updated_by_name: string | null
  is_overdue: boolean; is_due_today: boolean; task_age_minutes: number | null; remaining_minutes: number | null; overdue_minutes: number | null
  completion_delay_minutes: number | null; overdue_bucket: string | null; completed_on_time: boolean | null; completed_on_time_revised: boolean | null
}

export interface MyContext {
  profile: { id: string; email: string; full_name: string | null; is_active: boolean; theme: string; table_density: string; last_login_at: string | null }
  employee: (Employee & { company_name: string; unit_name: string | null; department_name: string | null }) | null
  roles: { id: string; code: string; name: string }[]
  scopes: { id: string; company_id: string; unit_id: string | null; department_id: string | null }[]
  permissions: string[]
  is_super_admin: boolean
}

export interface Notification {
  id: string; user_id: string; task_id: string | null; notification_type: string; title: string; message: string | null
  is_read: boolean; read_at: string | null; created_at: string
}

export type Permission =
  | 'task.view_all' | 'task.create' | 'task.edit' | 'task.assign' | 'task.reassign' | 'task.change_assigner' | 'task.review'
  | 'task.approve' | 'task.cancel' | 'task.reopen' | 'data.export' | 'data.import' | 'master.manage' | 'reports.view'
  | 'dashboard.team' | 'users.manage' | 'roles.manage' | 'audit.view' | 'settings.manage'
