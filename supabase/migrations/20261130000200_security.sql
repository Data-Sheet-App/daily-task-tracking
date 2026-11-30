-- =====================================================================
-- Security helpers, audit trail, immutability and Row Level Security
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helper functions (security definer so they can read RBAC tables)
-- ---------------------------------------------------------------------
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.is_active);
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.role_code = 'super_admin');
$$;

create or replace function public.has_permission(p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and (
    public.is_super_admin() or exists (
      select 1 from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions p on p.id = rp.permission_id
      where ur.user_id = auth.uid() and p.permission_code = p_code));
$$;

create or replace function public.current_employee_id()
returns uuid language sql stable security definer set search_path = public as $$
  select e.id from public.employees e where e.user_id = auth.uid() limit 1;
$$;

create or replace function public.in_scope(p_company uuid, p_unit uuid default null, p_department uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.user_access_scopes s
    where s.user_id = auth.uid() and s.company_id = p_company
      and (s.unit_id is null or s.unit_id = p_unit)
      and (s.department_id is null or s.department_id = p_department)));
$$;

create or replace function public.in_company_scope(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() or (public.is_active_user() and exists (
    select 1 from public.user_access_scopes s where s.user_id = auth.uid() and s.company_id = p_company));
$$;

create or replace function public.is_reporting_manager_of(p_employee uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with recursive chain as (
    select e.id, e.reporting_manager_id, 1 as depth from public.employees e where e.id = p_employee
    union all
    select e.id, e.reporting_manager_id, c.depth + 1 from public.employees e
    join chain c on e.id = c.reporting_manager_id where c.depth < 10)
  select p_employee is not null and public.current_employee_id() is not null and exists (
    select 1 from chain where reporting_manager_id = public.current_employee_id());
$$;

create or replace function public.can_view_task(p_task public.tasks)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_active_user() and (
    public.is_super_admin()
    or p_task.created_by = auth.uid()
    or (not p_task.is_draft and (
          p_task.assigned_to_id = public.current_employee_id()
       or p_task.assigned_from_id = public.current_employee_id()
       or (public.has_permission('task.view_all') and public.in_scope(p_task.company_id, p_task.unit_id, p_task.department_id))
       or public.is_reporting_manager_of(p_task.assigned_to_id)))), false);
$$;

create or replace function public.can_view_task_id(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select public.can_view_task(t) from public.tasks t where t.id = p_task_id), false);
$$;

-- Owner-level management: creator, assigner, manager in scope, super admin.
create or replace function public.can_manage_task(p_task public.tasks)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_active_user() and (
    public.is_super_admin()
    or (public.has_permission('task.edit') and (
          p_task.created_by = auth.uid()
       or p_task.assigned_from_id = public.current_employee_id()
       or public.is_reporting_manager_of(p_task.assigned_to_id)
       or (public.has_permission('task.review') and public.in_scope(p_task.company_id, p_task.unit_id, p_task.department_id))))), false);
$$;

-- Contributors may add remarks/attachments: the assignee or a task manager.
create or replace function public.can_update_task_id(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select public.can_view_task(t) and ((t.assigned_to_id = public.current_employee_id() and public.has_permission('task.edit')) or public.can_manage_task(t))
                   from public.tasks t where t.id = p_task_id), false);
$$;

-- An administrator may manage an account only if every scope it holds lies within the
-- administrator's own scope; Super Admin accounts are managed only by Super Admins.
create or replace function public.can_manage_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_super_admin() or (public.has_permission('users.manage')
    and not exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
                    where ur.user_id = p_user_id and r.role_code = 'super_admin')
    and not exists (select 1 from public.user_access_scopes s
                    where s.user_id = p_user_id and not public.in_scope(s.company_id, s.unit_id, s.department_id))), false);
$$;

-- ---------------------------------------------------------------------
-- Generic audit trigger
-- ---------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb; v_new jsonb; v_changed text[]; v_id text;
begin
  if tg_op in ('UPDATE','DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed from jsonb_object_keys(v_new) k
    where k not in ('updated_at','updated_by') and v_new -> k is distinct from v_old -> k;
    if v_changed is null then return new; end if;
  end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'setting_key', v_old ->> 'setting_key',
                   v_new ->> 'user_id', v_old ->> 'user_id', v_new ->> 'role_id', v_old ->> 'role_id');
  insert into public.audit_logs(table_name, record_id, action, old_data, new_data, changed_fields, user_id, user_email)
  values (tg_table_name, v_id, tg_op, v_old, v_new, v_changed, auth.uid(), auth.jwt() ->> 'email');
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['companies','units','departments','department_unit_mappings','employees',
    'task_types','priorities','task_statuses','user_profiles','roles','role_permissions','user_roles',
    'user_access_scopes','tasks','application_settings','task_attachments']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_trigger()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Immutable history tables
-- ---------------------------------------------------------------------
create or replace function public.prevent_history_update()
returns trigger language plpgsql as $$
begin
  raise exception 'History records are immutable (%).', tg_table_name using errcode = '42501';
end;
$$;

create trigger task_comments_immutable before update on public.task_comments
  for each row execute function public.prevent_history_update();
create trigger task_activity_history_immutable before update on public.task_activity_history
  for each row execute function public.prevent_history_update();
create trigger task_commitment_history_immutable before update on public.task_commitment_history
  for each row execute function public.prevent_history_update();
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.prevent_history_update();

-- Core workflow statuses cannot be removed or recoded.
create or replace function public.protect_system_statuses()
returns trigger language plpgsql as $$
begin
  if old.status_code in ('NOT_STARTED','IN_PROGRESS','ON_HOLD','PENDING_REVIEW','COMPLETED','REOPENED','CANCELLED') then
    if tg_op = 'DELETE' then
      raise exception 'System status "%" cannot be deleted.', old.status_name using errcode = '42501';
    elsif new.status_code <> old.status_code or new.status_category <> old.status_category or not new.is_active then
      raise exception 'System status "%" cannot be recoded, recategorised or deactivated.', old.status_name using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger task_statuses_protect before update or delete on public.task_statuses
  for each row execute function public.protect_system_statuses();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['companies','units','departments','department_unit_mappings','employees',
    'task_types','priorities','task_statuses','user_profiles','roles','permissions','role_permissions',
    'user_roles','user_access_scopes','task_number_counters','tasks','task_comments','task_activity_history',
    'task_commitment_history','task_attachments','notifications','notification_preferences',
    'saved_table_views','audit_logs','application_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Companies
create policy companies_select on public.companies for select to authenticated
  using (public.in_company_scope(id));
create policy companies_insert on public.companies for insert to authenticated
  with check (public.is_super_admin());
create policy companies_update on public.companies for update to authenticated
  using (public.has_permission('master.manage') and public.in_company_scope(id))
  with check (public.has_permission('master.manage') and public.in_company_scope(id));
create policy companies_delete on public.companies for delete to authenticated
  using (public.is_super_admin());

-- Units / department mappings / employees (company-bound masters)
create policy units_select on public.units for select to authenticated
  using (public.in_company_scope(company_id));
create policy units_write on public.units for all to authenticated
  using (public.has_permission('master.manage') and public.in_company_scope(company_id))
  with check (public.has_permission('master.manage') and public.in_company_scope(company_id));

create policy dum_select on public.department_unit_mappings for select to authenticated
  using (public.in_company_scope(company_id));
create policy dum_write on public.department_unit_mappings for all to authenticated
  using (public.has_permission('master.manage') and public.in_company_scope(company_id))
  with check (public.has_permission('master.manage') and public.in_company_scope(company_id));

create policy employees_select on public.employees for select to authenticated
  using (public.in_company_scope(company_id) or user_id = auth.uid());
create policy employees_write on public.employees for all to authenticated
  using (public.has_permission('master.manage') and public.in_scope(company_id, unit_id, department_id))
  with check (public.has_permission('master.manage') and public.in_scope(company_id, unit_id, department_id));

-- Global masters
do $$
declare t text;
begin
  foreach t in array array['departments','task_types','priorities','task_statuses']
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.is_active_user())', t, t);
    execute format('create policy %I_write on public.%I for all to authenticated
                    using (public.has_permission(''master.manage''))
                    with check (public.has_permission(''master.manage''))', t, t);
  end loop;
end $$;

-- RBAC
create policy user_profiles_select on public.user_profiles for select to authenticated
  using (id = auth.uid() or public.can_manage_user(id));
create policy user_profiles_update_self on public.user_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy user_profiles_update_admin on public.user_profiles for update to authenticated
  using (public.can_manage_user(id)) with check (public.can_manage_user(id));

-- Only an administrator who can manage the account may change its activation (never their own).
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_active is distinct from old.is_active and auth.uid() is not null
     and (new.id = auth.uid() or not public.can_manage_user(new.id)) then
    raise exception 'You are not permitted to change the activation of this account.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger user_profiles_guard before update on public.user_profiles
  for each row execute function public.guard_profile_update();

create policy roles_select on public.roles for select to authenticated using (public.is_active_user());
create policy roles_write on public.roles for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));
create policy permissions_select on public.permissions for select to authenticated using (public.is_active_user());
create policy role_permissions_select on public.role_permissions for select to authenticated using (public.is_active_user());
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.can_manage_user(user_id));
create policy user_access_scopes_select on public.user_access_scopes for select to authenticated
  using (user_id = auth.uid() or public.can_manage_user(user_id));
-- user_roles / user_access_scopes are written only via set_user_access() (security definer).

-- Tasks: read via RLS, all writes through server-side functions.
create policy tasks_select on public.tasks for select to authenticated using (public.can_view_task(tasks));

create policy task_comments_select on public.task_comments for select to authenticated
  using (public.can_view_task_id(task_id));
create policy task_activity_select on public.task_activity_history for select to authenticated
  using (public.can_view_task_id(task_id));
create policy task_commitment_select on public.task_commitment_history for select to authenticated
  using (public.can_view_task_id(task_id));
create policy task_attachments_select on public.task_attachments for select to authenticated
  using (public.can_view_task_id(task_id));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (public.can_update_task_id(task_id) and created_by = auth.uid());
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (created_by = auth.uid() or public.is_super_admin());

-- Notifications
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy notification_preferences_all on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy saved_views_all on public.saved_table_views for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Audit rows are scoped like the records they describe.
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_permission('audit.view') and (
    public.is_super_admin()
    or case
      when table_name = 'companies' then public.in_company_scope(record_id::uuid)
      when table_name = 'user_profiles' then public.can_manage_user((coalesce(new_data, old_data) ->> 'id')::uuid)
      when table_name in ('user_roles','user_access_scopes') then public.can_manage_user((coalesce(new_data, old_data) ->> 'user_id')::uuid)
      when table_name = 'tasks' then public.can_view_task(jsonb_populate_record(null::public.tasks, coalesce(new_data, old_data)))
      when coalesce(new_data, old_data) ? 'task_id' then public.can_view_task_id((coalesce(new_data, old_data) ->> 'task_id')::uuid)
      when coalesce(new_data, old_data) ? 'company_id' then
        public.in_company_scope((coalesce(new_data, old_data) ->> 'company_id')::uuid)
      else true end));

create policy settings_select on public.application_settings for select to authenticated using (true);
create policy settings_select_anon on public.application_settings for select to anon
  using (setting_key in ('app_name','company_name','company_logo_url','app_version','copyright_text'));
create policy settings_write on public.application_settings for all to authenticated
  using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));

-- Hosted projects no longer grant table privileges to API roles by default; RLS policies decide row access.
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

-- Defence in depth: regular users can never modify history directly.
revoke insert, update, delete on public.task_comments, public.task_activity_history,
  public.task_commitment_history, public.audit_logs, public.task_number_counters from anon, authenticated;
revoke insert, update, delete on public.tasks from anon, authenticated;
revoke all on public.user_roles, public.user_access_scopes from anon;
revoke insert, update, delete on public.user_roles, public.user_access_scopes from authenticated;
