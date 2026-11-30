-- =====================================================================
-- Reference data required by the application (roles, permissions,
-- default masters, settings)
-- =====================================================================
insert into public.permissions(permission_code, permission_name, description, display_order) values
  ('task.view_all',       'View',               'View all tasks within the user''s access scope', 10),
  ('task.create',         'Create',             'Create tasks', 20),
  ('task.edit',           'Edit',               'Edit tasks the user created, assigned or manages', 30),
  ('task.assign',         'Assign',             'Assign tasks to other employees', 40),
  ('task.reassign',       'Reassign',           'Reassign tasks to a different employee', 50),
  ('task.change_assigner','Change Assigned From','Change the "Assigned From" employee', 55),
  ('task.review',         'Review',             'Review tasks submitted for review', 60),
  ('task.approve',        'Approve',            'Approve task completion', 70),
  ('task.cancel',         'Cancel',             'Cancel tasks', 80),
  ('task.reopen',         'Reopen',             'Reopen completed or cancelled tasks', 85),
  ('data.export',         'Export',             'Export tasks and reports to Excel/CSV', 90),
  ('data.import',         'Import',             'Import tasks and master data from Excel', 95),
  ('master.manage',       'Manage Master Data', 'Create and maintain master data', 100),
  ('reports.view',        'View Reports',       'Access reports', 110),
  ('dashboard.team',      'Team Dashboard',     'Access team performance dashboard', 120),
  ('users.manage',        'Manage Users',       'Create users, assign roles and access scopes', 130),
  ('roles.manage',        'Manage Roles',       'Edit the role and permission matrix', 140),
  ('audit.view',          'View Audit Logs',    'View audit logs', 150),
  ('settings.manage',     'Manage Settings',    'Change application settings', 160)
on conflict (permission_code) do nothing;

insert into public.roles(role_code, role_name, description, is_system) values
  ('super_admin', 'Super Admin', 'Complete application access across all companies', true),
  ('admin', 'Admin', 'Manages authorised company/unit data, master data, tasks and reports', true),
  ('manager', 'Department Head / Manager', 'Creates, assigns, reviews and approves tasks for the department', true),
  ('employee', 'Employee', 'Works on assigned tasks and records daily progress', true),
  ('viewer', 'Viewer / Management', 'Read-only access to authorised dashboards and reports', true)
on conflict (role_code) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where (r.role_code = 'super_admin')
   or (r.role_code = 'admin' and p.permission_code not in ('roles.manage'))
   or (r.role_code = 'manager' and p.permission_code in ('task.view_all','task.create','task.edit','task.assign','task.reassign',
        'task.change_assigner','task.review','task.approve','task.cancel','task.reopen','data.export','data.import','reports.view','dashboard.team'))
   or (r.role_code = 'employee' and p.permission_code in ('task.create','task.edit','task.assign'))
   or (r.role_code = 'viewer' and p.permission_code in ('task.view_all','reports.view','dashboard.team','data.export'))
on conflict do nothing;

insert into public.task_types(task_type_name, display_order) values
  ('Daily Routine', 1), ('Operational', 2), ('Project Development', 3), ('Process Improvement', 4), ('Meeting', 5),
  ('Follow-up', 6), ('Training', 7), ('Documentation', 8), ('Maintenance', 9), ('Audit', 10), ('Compliance', 11),
  ('Management Instruction', 12), ('Other', 13)
on conflict (task_type_name) do nothing;

insert into public.priorities(priority_name, priority_level, display_color, display_order) values
  ('Critical', 4, '#dc2626', 1), ('High', 3, '#ea580c', 2), ('Medium', 2, '#2563eb', 3), ('Low', 1, '#64748b', 4)
on conflict (priority_name) do nothing;

insert into public.task_statuses(status_code, status_name, display_color, status_category, display_order) values
  ('NOT_STARTED', 'Not Started', '#64748b', 'open', 1),
  ('IN_PROGRESS', 'In Progress', '#2563eb', 'open', 2),
  ('ON_HOLD', 'On Hold', '#d97706', 'open', 3),
  ('PENDING_REVIEW', 'Pending Review', '#7c3aed', 'review', 4),
  ('COMPLETED', 'Completed', '#16a34a', 'completed', 5),
  ('REOPENED', 'Reopened', '#db2777', 'open', 6),
  ('CANCELLED', 'Cancelled', '#475569', 'cancelled', 7)
on conflict (status_code) do nothing;

insert into public.application_settings(setting_key, setting_value, description) values
  ('app_name', '"daily-task-tracking"', 'Application name shown in the header'),
  ('company_name', '"Your Company"', 'Company name used in the footer copyright'),
  ('company_logo_url', '""', 'URL of the company logo shown in the header'),
  ('app_version', '"1.0.0"', 'Application version shown in the footer'),
  ('copyright_text', '"All rights reserved."', 'Footer copyright text'),
  ('timezone', '"Asia/Kolkata"', 'IANA time zone used to display dates and compute daily boundaries'),
  ('review_required', 'true', 'When true, tasks marked as requiring review must be approved before completion'),
  ('reminder_hours', '[24, 1]', 'Default hours before the commitment date to send reminders'),
  ('default_page_size', '50', 'Default number of rows per page in the task tracker'),
  ('max_attachment_mb', '10', 'Maximum attachment size in MB')
on conflict (setting_key) do nothing;
