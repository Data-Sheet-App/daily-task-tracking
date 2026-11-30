-- =====================================================================
-- Daily Task Tracking - Core schema
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.set_audit_fields()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Master data
-- ---------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  company_code text not null unique,
  company_name text not null,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  unit_code text not null,
  unit_name text not null,
  location text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (company_id, unit_code)
);
create index units_company_idx on public.units(company_id);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  department_code text not null unique,
  department_name text not null,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.department_unit_mappings (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  unit_id uuid not null references public.units(id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (department_id, unit_id)
);
create index dum_company_unit_idx on public.department_unit_mappings(company_id, unit_id);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  employee_name text not null,
  company_id uuid not null references public.companies(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  department_id uuid references public.departments(id) on delete restrict,
  designation text,
  reporting_manager_id uuid references public.employees(id) on delete set null,
  email text unique,
  mobile_number text,
  user_id uuid unique references auth.users(id) on delete set null,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint employees_email_chk check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create index employees_scope_idx on public.employees(company_id, unit_id, department_id);
create index employees_manager_idx on public.employees(reporting_manager_id);

create table public.task_types (
  id uuid primary key default gen_random_uuid(),
  task_type_name text not null unique,
  description text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.priorities (
  id uuid primary key default gen_random_uuid(),
  priority_name text not null unique,
  priority_level integer not null default 0,
  display_color text not null default '#64748b',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint priorities_color_chk check (display_color ~* '^#[0-9a-f]{6}$')
);

-- status_category drives workflow logic: open | review | completed | cancelled
create table public.task_statuses (
  id uuid primary key default gen_random_uuid(),
  status_code text not null unique,
  status_name text not null unique,
  display_color text not null default '#64748b',
  status_category text not null default 'open',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint task_statuses_category_chk check (status_category in ('open','review','completed','cancelled')),
  constraint task_statuses_color_chk check (display_color ~* '^#[0-9a-f]{6}$')
);

-- ---------------------------------------------------------------------
-- Users, roles and permissions
-- ---------------------------------------------------------------------
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  is_active boolean not null default true,
  theme text not null default 'light',
  table_density text not null default 'compact',
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint user_profiles_theme_chk check (theme in ('light','dark','system')),
  constraint user_profiles_density_chk check (table_density in ('compact','comfortable'))
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  role_code text not null unique,
  role_name text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  permission_code text not null unique,
  permission_name text not null,
  description text,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role_id)
);

-- A scope row grants access to a company, optionally narrowed to a unit and department.
create table public.user_access_scopes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid references public.units(id) on delete cascade,
  department_id uuid references public.departments(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create unique index user_access_scopes_uniq on public.user_access_scopes
  (user_id, company_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------
create table public.task_number_counters (
  counter_date date primary key,
  last_value integer not null default 0
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  task_code text not null unique,
  task_date timestamptz not null default now(),
  company_id uuid not null references public.companies(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  department_id uuid references public.departments(id) on delete restrict,
  task_type_id uuid references public.task_types(id) on delete restrict,
  description text not null,
  assigned_from_id uuid references public.employees(id) on delete restrict,
  assigned_to_id uuid references public.employees(id) on delete restrict,
  priority_id uuid references public.priorities(id) on delete restrict,
  original_commitment_at timestamptz,
  commitment_at timestamptz,
  status_id uuid not null references public.task_statuses(id) on delete restrict,
  is_draft boolean not null default false,
  requires_review boolean not null default true,
  latest_remark text,
  assigned_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  reopened_count integer not null default 0,
  commitment_revision_count integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint tasks_description_chk check (length(trim(description)) > 0),
  constraint tasks_commitment_chk check (commitment_at is null or commitment_at >= date_trunc('minute', task_date)),
  constraint tasks_assigned_chk check (is_draft or (assigned_to_id is not null and commitment_at is not null))
);
create index tasks_scope_idx on public.tasks(company_id, unit_id, department_id);
create index tasks_assigned_to_idx on public.tasks(assigned_to_id);
create index tasks_assigned_from_idx on public.tasks(assigned_from_id);
create index tasks_status_idx on public.tasks(status_id);
create index tasks_commitment_idx on public.tasks(commitment_at);
create index tasks_task_date_idx on public.tasks(task_date);
create index tasks_created_by_idx on public.tasks(created_by);
create index tasks_completed_at_idx on public.tasks(completed_at);
create index tasks_description_trgm on public.tasks using gin (to_tsvector('simple', description));

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  comment_text text not null,
  comment_type text not null default 'remark',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint task_comments_text_chk check (length(trim(comment_text)) > 0),
  constraint task_comments_type_chk check (comment_type in ('remark','review','system'))
);
create index task_comments_task_idx on public.task_comments(task_id, created_at);

create table public.task_activity_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  action text not null,
  field_name text,
  old_value text,
  new_value text,
  old_ref uuid,
  new_ref uuid,
  details jsonb not null default '{}'::jsonb,
  employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index tah_task_idx on public.task_activity_history(task_id, created_at);
create index tah_created_idx on public.task_activity_history(created_at);

create table public.task_commitment_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  old_commitment_at timestamptz,
  new_commitment_at timestamptz not null,
  reason text,
  employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index tch_task_idx on public.task_commitment_history(task_id, created_at);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  file_path text not null unique,
  file_name text not null,
  file_size bigint,
  mime_type text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id) on delete set null
);
create index task_attachments_task_idx on public.task_attachments(task_id);

-- ---------------------------------------------------------------------
-- Notifications, preferences, views, audit, settings
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  notification_type text not null,
  title text not null,
  message text,
  channel text not null default 'in_app',
  dedupe_key text unique,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index notifications_user_idx on public.notifications(user_id, is_read, created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  teams_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  remind_before_hours integer[] not null default array[24, 1],
  remind_at_deadline boolean not null default true,
  daily_overdue_reminder boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.saved_table_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  view_key text not null default 'task_tracker',
  view_name text not null,
  config jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (user_id, view_key, view_name)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  changed_fields text[],
  user_id uuid,
  user_email text,
  created_at timestamptz not null default now()
);
create index audit_logs_table_idx on public.audit_logs(table_name, created_at desc);
create index audit_logs_record_idx on public.audit_logs(record_id);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create table public.application_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  description text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

-- updated_at / updated_by triggers
do $$
declare t text;
begin
  foreach t in array array['companies','units','departments','department_unit_mappings','employees',
    'task_types','priorities','task_statuses','user_profiles','roles','tasks','saved_table_views',
    'application_settings']
  loop
    execute format('create trigger %I_audit_fields before insert or update on public.%I
                    for each row execute function public.set_audit_fields()', t, t);
  end loop;
end $$;
