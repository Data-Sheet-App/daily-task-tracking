-- =====================================================================
-- Task operations (server-side, transactional, fully audited)
-- =====================================================================

create or replace function public.app_setting(p_key text, p_default jsonb default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select setting_value from public.application_settings where setting_key = p_key), p_default);
$$;

create or replace function public.status_id_by_code(p_code text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.task_statuses where status_code = p_code;
$$;

create or replace function public.next_task_code(p_at timestamptz default now())
returns text language plpgsql security definer set search_path = public as $$
declare
  v_tz text := coalesce(nullif(public.app_setting('timezone') #>> '{}', ''), 'Asia/Kolkata');
  v_day date := (p_at at time zone v_tz)::date;
  v_next integer;
begin
  insert into public.task_number_counters(counter_date, last_value) values (v_day, 1)
  on conflict (counter_date) do update set last_value = task_number_counters.last_value + 1
  returning last_value into v_next;
  return 'TSK-' || to_char(v_day, 'YYYYMMDD') || '-' || lpad(v_next::text, 4, '0');
end;
$$;

-- Human-readable labels for history entries
create or replace function public.ref_label(p_field text, p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case p_field
    when 'company_id' then (select company_name from public.companies where id = p_id)
    when 'unit_id' then (select unit_name from public.units where id = p_id)
    when 'department_id' then (select department_name from public.departments where id = p_id)
    when 'task_type_id' then (select task_type_name from public.task_types where id = p_id)
    when 'assigned_from_id' then (select employee_name from public.employees where id = p_id)
    when 'assigned_to_id' then (select employee_name from public.employees where id = p_id)
    when 'priority_id' then (select priority_name from public.priorities where id = p_id)
    when 'status_id' then (select status_name from public.task_statuses where id = p_id)
  end;
$$;

create or replace function public.fmt_ts(p_ts timestamptz)
returns text language sql stable security definer set search_path = public as $$
  select case when p_ts is null then null else
    to_char(p_ts at time zone coalesce(nullif(public.app_setting('timezone') #>> '{}', ''), 'Asia/Kolkata'), 'DD-Mon-YY HH12:MI AM') end;
$$;

create or replace function public.log_task_activity(
  p_task_id uuid, p_action text, p_field text default null,
  p_old text default null, p_new text default null,
  p_old_ref uuid default null, p_new_ref uuid default null, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.task_activity_history(task_id, action, field_name, old_value, new_value, old_ref, new_ref,
    details, employee_id, created_by)
  values (p_task_id, p_action, p_field, p_old, p_new, p_old_ref, p_new_ref, coalesce(p_details, '{}'::jsonb),
    public.current_employee_id(), auth.uid());
$$;

-- In-app notification for an employee (skips the acting user and disabled preferences).
create or replace function public.notify_employee(
  p_employee uuid, p_task_id uuid, p_type text, p_title text, p_message text,
  p_dedupe text default null, p_include_self boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  select e.user_id into v_user from public.employees e where e.id = p_employee and e.is_active;
  if v_user is null then return; end if;
  if v_user = auth.uid() and not p_include_self then return; end if;
  if exists (select 1 from public.notification_preferences np where np.user_id = v_user and not np.in_app_enabled) then
    return;
  end if;
  insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key, created_by)
  values (v_user, p_task_id, p_type, p_title, p_message, p_dedupe, auth.uid())
  on conflict (dedupe_key) do nothing;
end;
$$;

-- Validates organisational fields of a task against masters and caller scope.
create or replace function public.validate_task_org(p_company uuid, p_unit uuid, p_department uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_company is null then
    raise exception 'Company is required.' using errcode = '22023', hint = 'company_id';
  end if;
  if not exists (select 1 from public.companies where id = p_company and is_active) then
    raise exception 'Selected company is inactive or does not exist.' using errcode = '22023', hint = 'company_id';
  end if;
  if p_unit is not null and not exists (select 1 from public.units where id = p_unit and company_id = p_company and is_active) then
    raise exception 'Selected unit does not belong to the company or is inactive.' using errcode = '22023', hint = 'unit_id';
  end if;
  if p_department is not null then
    if not exists (select 1 from public.departments where id = p_department and is_active) then
      raise exception 'Selected department is inactive or does not exist.' using errcode = '22023', hint = 'department_id';
    end if;
    if p_unit is not null and exists (select 1 from public.department_unit_mappings where unit_id = p_unit)
       and not exists (select 1 from public.department_unit_mappings
                       where unit_id = p_unit and department_id = p_department and is_active) then
      raise exception 'Selected department is not mapped to the unit.' using errcode = '22023', hint = 'department_id';
    end if;
  end if;
  if not (public.in_scope(p_company, p_unit, p_department)
          or exists (select 1 from public.employees e where e.id = public.current_employee_id() and e.company_id = p_company
                     and e.unit_id is not distinct from p_unit and e.department_id is not distinct from p_department)) then
    raise exception 'You do not have access to the selected company, unit or department.' using errcode = '42501', hint = 'company_id';
  end if;
end;
$$;

create or replace function public.validate_assignee(p_assignee uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_emp public.employees;
begin
  if p_assignee is null then return; end if;
  select * into v_emp from public.employees where id = p_assignee;
  if not found or not v_emp.is_active then
    raise exception 'Assigned employee is inactive or does not exist.' using errcode = '22023', hint = 'assigned_to_id';
  end if;
  if p_assignee = public.current_employee_id() then return; end if;
  if not public.has_permission('task.assign') then
    raise exception 'You are only permitted to assign tasks to yourself.' using errcode = '42501', hint = 'assigned_to_id';
  end if;
  if not (public.in_scope(v_emp.company_id, v_emp.unit_id, v_emp.department_id)
          or public.is_reporting_manager_of(p_assignee)
          or v_emp.id = (select reporting_manager_id from public.employees where id = public.current_employee_id())) then
    raise exception 'You do not have access to assign tasks to %.', v_emp.employee_name using errcode = '42501', hint = 'assigned_to_id';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Create
-- ---------------------------------------------------------------------
create or replace function public.create_task(p_task jsonb, p_mode text default 'assign')
returns public.tasks language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.current_employee_id();
  v_task public.tasks;
  v_draft boolean := (p_mode = 'draft');
  v_from uuid := coalesce(nullif(p_task ->> 'assigned_from_id', '')::uuid, v_me);
  v_to uuid := nullif(p_task ->> 'assigned_to_id', '')::uuid;
  v_date timestamptz := coalesce(nullif(p_task ->> 'task_date', '')::timestamptz, now());
  v_commit timestamptz := nullif(p_task ->> 'commitment_at', '')::timestamptz;
  v_status uuid := coalesce(nullif(p_task ->> 'status_id', '')::uuid, public.status_id_by_code('NOT_STARTED'));
  v_remark text := nullif(trim(p_task ->> 'remark'), '');
  v_review boolean := coalesce((p_task ->> 'requires_review')::boolean, (public.app_setting('review_required', 'true'))::boolean);
  v_dedupe text := nullif(p_task ->> 'client_request_id', '');
begin
  if not public.has_permission('task.create') then
    raise exception 'You are not permitted to create tasks.' using errcode = '42501';
  end if;
  if p_mode not in ('draft','assign') then
    raise exception 'Invalid save mode %.', p_mode using errcode = '22023';
  end if;
  -- idempotency: a repeated submit with the same client_request_id returns the original task
  if v_dedupe is not null then
    select t.* into v_task from public.tasks t
    join public.task_activity_history h on h.task_id = t.id and h.action = 'created'
    where h.details ->> 'client_request_id' = v_dedupe and h.created_by = auth.uid() limit 1;
    if found then return v_task; end if;
  end if;
  if nullif(trim(p_task ->> 'description'), '') is null then
    raise exception 'Task description is required.' using errcode = '22023', hint = 'description';
  end if;
  perform public.validate_task_org((p_task ->> 'company_id')::uuid, nullif(p_task ->> 'unit_id','')::uuid,
                                   nullif(p_task ->> 'department_id','')::uuid);
  if v_from is distinct from v_me and not public.has_permission('task.change_assigner') then
    raise exception 'You are not permitted to change "Assigned From".' using errcode = '42501', hint = 'assigned_from_id';
  end if;
  if not v_draft then
    if v_to is null then
      raise exception 'Assigned To is required.' using errcode = '22023', hint = 'assigned_to_id';
    end if;
    if v_commit is null then
      raise exception 'Commitment date is required.' using errcode = '22023', hint = 'commitment_at';
    end if;
  end if;
  perform public.validate_assignee(v_to);
  if v_commit is not null and v_commit < date_trunc('minute', v_date) then
    raise exception 'Commitment date cannot be earlier than the task date.' using errcode = '22023', hint = 'commitment_at';
  end if;
  if (select status_category from public.task_statuses where id = v_status) not in ('open') then
    v_status := public.status_id_by_code('NOT_STARTED');
  end if;

  insert into public.tasks(task_code, task_date, company_id, unit_id, department_id, task_type_id, description,
    assigned_from_id, assigned_to_id, priority_id, original_commitment_at, commitment_at, status_id, is_draft,
    requires_review, latest_remark, assigned_at, created_by, updated_by)
  values (public.next_task_code(v_date), v_date, (p_task ->> 'company_id')::uuid, nullif(p_task ->> 'unit_id','')::uuid,
    nullif(p_task ->> 'department_id','')::uuid, nullif(p_task ->> 'task_type_id','')::uuid, trim(p_task ->> 'description'),
    v_from, v_to, nullif(p_task ->> 'priority_id','')::uuid, v_commit, v_commit, v_status, v_draft,
    v_review, v_remark, case when v_draft then null else now() end, auth.uid(), auth.uid())
  returning * into v_task;

  perform public.log_task_activity(v_task.id, 'created', 'status_id', null, public.ref_label('status_id', v_status),
    null, v_status, jsonb_build_object('draft', v_draft, 'client_request_id', v_dedupe));
  if v_commit is not null then
    insert into public.task_commitment_history(task_id, old_commitment_at, new_commitment_at, reason, employee_id, created_by)
    values (v_task.id, null, v_commit, 'Initial commitment', v_me, auth.uid());
  end if;
  if v_remark is not null then
    insert into public.task_comments(task_id, employee_id, comment_text, created_by) values (v_task.id, v_me, v_remark, auth.uid());
    perform public.log_task_activity(v_task.id, 'remark_added', 'remark', null, v_remark);
  end if;
  if not v_draft then
    perform public.log_task_activity(v_task.id, 'assigned', 'assigned_to_id', null, public.ref_label('assigned_to_id', v_to), null, v_to);
    perform public.notify_employee(v_to, v_task.id, 'task_assigned', 'New task assigned: ' || v_task.task_code,
      left(v_task.description, 160) || ' (due ' || public.fmt_ts(v_commit) || ')');
  end if;
  return v_task;
end;
$$;

-- ---------------------------------------------------------------------
-- Status changes (workflow rules)
-- ---------------------------------------------------------------------
create or replace function public.change_task_status(p_task_id uuid, p_status_id uuid, p_reason text default null)
returns public.tasks language plpgsql security definer set search_path = public as $$
declare
  v_task public.tasks;
  v_old public.task_statuses;
  v_new public.task_statuses;
  v_me uuid := public.current_employee_id();
  v_is_assignee boolean;
  v_manage boolean;
  v_reason text := nullif(trim(p_reason), '');
  v_action text := 'status_changed';
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.can_view_task(v_task) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  select * into v_old from public.task_statuses where id = v_task.status_id;
  select * into v_new from public.task_statuses where id = p_status_id and is_active;
  if not found then
    raise exception 'Invalid task status.' using errcode = '22023', hint = 'status_id';
  end if;
  if v_old.id = v_new.id then return v_task; end if;
  if v_task.is_draft and v_new.status_category <> 'open' then
    raise exception 'Assign the draft task before changing its status.' using errcode = '22023', hint = 'status_id';
  end if;

  v_is_assignee := coalesce(v_task.assigned_to_id = v_me, false) and public.has_permission('task.edit');
  v_manage := coalesce(public.can_manage_task(v_task), false);

  if v_old.status_category in ('completed','cancelled') then
    -- closed tasks can only be reopened
    if v_new.status_code <> 'REOPENED' then
      raise exception 'Closed tasks must be reopened first.' using errcode = '22023', hint = 'status_id';
    end if;
  end if;

  if v_new.status_code = 'REOPENED' then
    if v_old.status_category not in ('completed','cancelled') then
      raise exception 'Only completed or cancelled tasks can be reopened.' using errcode = '22023', hint = 'status_id';
    end if;
    if not (v_manage and public.has_permission('task.reopen')) then
      raise exception 'You are not permitted to reopen this task.' using errcode = '42501';
    end if;
    if v_reason is null then
      raise exception 'A reason is required to reopen a task.' using errcode = '22023', hint = 'reason';
    end if;
    v_action := 'reopened';
  elsif v_new.status_category = 'cancelled' then
    if not (v_manage and public.has_permission('task.cancel')) then
      raise exception 'You are not permitted to cancel this task.' using errcode = '42501';
    end if;
    if v_reason is null then
      raise exception 'A reason is required to cancel a task.' using errcode = '22023', hint = 'reason';
    end if;
    v_action := 'cancelled';
  elsif v_new.status_category = 'completed' then
    if v_task.requires_review and public.app_setting('review_required', 'true')::boolean
       and not (v_is_assignee and coalesce(v_task.assigned_from_id = v_me, false)) then  -- self-assigned tasks skip review
      if not (v_manage and public.has_permission('task.approve')) then
        raise exception 'This task requires review. Submit it for review instead.' using errcode = '42501', hint = 'status_id';
      end if;
    elsif not (v_is_assignee or v_manage) then
      raise exception 'You are not permitted to complete this task.' using errcode = '42501';
    end if;
    v_action := case when v_old.status_category = 'review' then 'approved' else 'completed' end;
  elsif v_new.status_category = 'review' then
    if not v_task.requires_review or not public.app_setting('review_required', 'true')::boolean then
      raise exception 'This task does not require review. Mark it Completed instead.' using errcode = '22023', hint = 'status_id';
    end if;
    if not (v_is_assignee or v_manage) then
      raise exception 'Only the assignee can submit this task for review.' using errcode = '42501';
    end if;
    v_action := 'submitted_for_review';
  else
    if not (v_is_assignee or v_manage) then
      raise exception 'You are not permitted to update the status of this task.' using errcode = '42501';
    end if;
    if v_old.status_category = 'review' and not v_is_assignee then
      v_action := 'review_returned';
    end if;
  end if;

  update public.tasks set
    status_id = v_new.id,
    started_at = case when v_new.status_code = 'IN_PROGRESS' and started_at is null then now() else started_at end,
    submitted_at = case when v_new.status_category = 'review' then now() else submitted_at end,
    completed_at = case when v_new.status_category = 'completed' then now()
                        when v_new.status_code = 'REOPENED' then null else completed_at end,
    completed_by = case when v_new.status_category = 'completed' then auth.uid()
                        when v_new.status_code = 'REOPENED' then null else completed_by end,
    cancelled_at = case when v_new.status_category = 'cancelled' then now()
                        when v_new.status_code = 'REOPENED' then null else cancelled_at end,
    reopened_count = reopened_count + case when v_new.status_code = 'REOPENED' then 1 else 0 end,
    latest_remark = coalesce(v_reason, latest_remark)
  where id = p_task_id returning * into v_task;

  perform public.log_task_activity(p_task_id, v_action, 'status_id', v_old.status_name, v_new.status_name,
    v_old.id, v_new.id, jsonb_build_object('reason', v_reason));
  if v_reason is not null then
    insert into public.task_comments(task_id, employee_id, comment_text, comment_type, created_by)
    values (p_task_id, v_me, v_new.status_name || ': ' || v_reason,
            case when v_action in ('approved','review_returned') then 'review' else 'remark' end, auth.uid());
  end if;

  -- notifications
  if v_action = 'submitted_for_review' then
    perform public.notify_employee(v_task.assigned_from_id, p_task_id, 'task_submitted_for_review',
      'Task submitted for review: ' || v_task.task_code, left(v_task.description, 160));
  elsif v_action in ('approved','completed') then
    perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'task_completed', 'Task completed: ' || v_task.task_code, left(v_task.description, 160));
    perform public.notify_employee(v_task.assigned_from_id, p_task_id, 'task_completed', 'Task completed: ' || v_task.task_code, left(v_task.description, 160));
  elsif v_action = 'reopened' then
    perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'task_reopened', 'Task reopened: ' || v_task.task_code, v_reason);
  elsif v_action = 'cancelled' then
    perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'task_cancelled', 'Task cancelled: ' || v_task.task_code, v_reason);
  else
    perform public.notify_employee(case when v_is_assignee then v_task.assigned_from_id else v_task.assigned_to_id end,
      p_task_id, 'task_status_updated', v_task.task_code || ' is now ' || v_new.status_name, left(v_task.description, 160));
  end if;
  return v_task;
end;
$$;

-- ---------------------------------------------------------------------
-- Update (inline editing / drawer). Records every changed field.
-- ---------------------------------------------------------------------
create or replace function public.update_task(
  p_task_id uuid, p_changes jsonb, p_reason text default null, p_expected_updated_at timestamptz default null)
returns public.tasks language plpgsql security definer set search_path = public as $$
declare
  v_task public.tasks;
  v_me uuid := public.current_employee_id();
  v_manage boolean;
  v_is_assignee boolean;
  v_reason text := nullif(trim(p_reason), '');
  v_key text;
  v_ref_fields text[] := array['company_id','unit_id','department_id','task_type_id','priority_id','assigned_from_id'];
  v_old_ref uuid; v_new_ref uuid;
  v_new_commit timestamptz;
  v_new_to uuid;
  v_assigning boolean := false;
  v_company uuid; v_unit uuid; v_department uuid;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.can_view_task(v_task) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  if p_expected_updated_at is not null and date_trunc('milliseconds', v_task.updated_at) <> date_trunc('milliseconds', p_expected_updated_at) then
    raise exception 'This task was modified by another user. Refresh and try again.' using errcode = '40001';
  end if;
  v_manage := public.can_manage_task(v_task);
  v_is_assignee := coalesce(v_task.assigned_to_id = v_me, false) and public.has_permission('task.edit');

  -- Fields an assignee (without manage rights) may change
  if not v_manage then
    for v_key in select jsonb_object_keys(p_changes) loop
      if v_key not in ('status_id','remark','commitment_at') or not v_is_assignee then
        raise exception 'You are not permitted to edit "%" on this task.', v_key using errcode = '42501', hint = v_key;
      end if;
    end loop;
  end if;
  if (select status_category from public.task_statuses where id = v_task.status_id) in ('completed','cancelled')
     and exists (select 1 from jsonb_object_keys(p_changes) k where k not in ('status_id','remark')) then
    raise exception 'Closed tasks cannot be edited. Reopen the task first.' using errcode = '22023';
  end if;

  -- Organisation
  if p_changes ?| array['company_id','unit_id','department_id'] then
    v_company := coalesce(nullif(p_changes ->> 'company_id','')::uuid, case when p_changes ? 'company_id' then null else v_task.company_id end);
    v_unit := case when p_changes ? 'unit_id' then nullif(p_changes ->> 'unit_id','')::uuid else v_task.unit_id end;
    v_department := case when p_changes ? 'department_id' then nullif(p_changes ->> 'department_id','')::uuid else v_task.department_id end;
    perform public.validate_task_org(v_company, v_unit, v_department);
  end if;

  -- Description
  if p_changes ? 'description' then
    if nullif(trim(p_changes ->> 'description'), '') is null then
      raise exception 'Task description is required.' using errcode = '22023', hint = 'description';
    end if;
    if trim(p_changes ->> 'description') is distinct from v_task.description then
      perform public.log_task_activity(p_task_id, 'updated', 'description', v_task.description, trim(p_changes ->> 'description'));
      update public.tasks set description = trim(p_changes ->> 'description') where id = p_task_id;
    end if;
  end if;

  -- Task date
  if p_changes ? 'task_date' and (p_changes ->> 'task_date')::timestamptz is distinct from v_task.task_date then
    if v_task.commitment_at is not null and v_task.commitment_at < date_trunc('minute', (p_changes ->> 'task_date')::timestamptz) then
      raise exception 'Task date cannot be later than the commitment date.' using errcode = '22023', hint = 'task_date';
    end if;
    perform public.log_task_activity(p_task_id, 'updated', 'task_date', public.fmt_ts(v_task.task_date), public.fmt_ts((p_changes ->> 'task_date')::timestamptz));
    update public.tasks set task_date = (p_changes ->> 'task_date')::timestamptz where id = p_task_id;
  end if;

  -- Simple reference fields
  foreach v_key in array v_ref_fields loop
    if p_changes ? v_key then
      execute format('select ($1).%I', v_key) into v_old_ref using v_task;
      v_new_ref := nullif(p_changes ->> v_key, '')::uuid;
      if v_new_ref is distinct from v_old_ref then
        if v_key = 'assigned_from_id' and not public.has_permission('task.change_assigner') then
          raise exception 'You are not permitted to change "Assigned From".' using errcode = '42501', hint = v_key;
        end if;
        if v_key = 'company_id' and v_new_ref is null then
          raise exception 'Company is required.' using errcode = '22023', hint = v_key;
        end if;
        execute format('update public.tasks set %I = $1 where id = $2', v_key) using v_new_ref, p_task_id;
        perform public.log_task_activity(p_task_id, 'updated', v_key, public.ref_label(v_key, v_old_ref),
          public.ref_label(v_key, v_new_ref), v_old_ref, v_new_ref);
      end if;
    end if;
  end loop;

  if p_changes ? 'requires_review' and (p_changes ->> 'requires_review')::boolean is distinct from v_task.requires_review then
    update public.tasks set requires_review = (p_changes ->> 'requires_review')::boolean where id = p_task_id;
    perform public.log_task_activity(p_task_id, 'updated', 'requires_review', v_task.requires_review::text, p_changes ->> 'requires_review');
  end if;

  -- Assignment / reassignment
  if p_changes ? 'assigned_to_id' then
    v_new_to := nullif(p_changes ->> 'assigned_to_id', '')::uuid;
    if v_new_to is distinct from v_task.assigned_to_id then
      if v_new_to is null and not v_task.is_draft then
        raise exception 'Assigned To is required.' using errcode = '22023', hint = 'assigned_to_id';
      end if;
      if not v_task.is_draft and v_task.assigned_to_id is not null and not public.has_permission('task.reassign') then
        raise exception 'You are not permitted to reassign tasks.' using errcode = '42501', hint = 'assigned_to_id';
      end if;
      perform public.validate_assignee(v_new_to);
      update public.tasks set assigned_to_id = v_new_to, assigned_at = case when is_draft then assigned_at else now() end where id = p_task_id;
      if v_task.is_draft then
        perform public.log_task_activity(p_task_id, 'updated', 'assigned_to_id', public.ref_label('assigned_to_id', v_task.assigned_to_id),
          public.ref_label('assigned_to_id', v_new_to), v_task.assigned_to_id, v_new_to);
      else
        perform public.log_task_activity(p_task_id, 'reassigned', 'assigned_to_id', public.ref_label('assigned_to_id', v_task.assigned_to_id),
          public.ref_label('assigned_to_id', v_new_to), v_task.assigned_to_id, v_new_to, jsonb_build_object('reason', v_reason));
        perform public.notify_employee(v_new_to, p_task_id, 'task_reassigned', 'Task reassigned to you: ' || v_task.task_code, left(v_task.description, 160));
        perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'task_reassigned', 'Task reassigned: ' || v_task.task_code,
          'Now assigned to ' || public.ref_label('assigned_to_id', v_new_to));
      end if;
    end if;
  end if;

  -- Commitment date
  if p_changes ? 'commitment_at' then
    v_new_commit := nullif(p_changes ->> 'commitment_at', '')::timestamptz;
    if v_new_commit is distinct from v_task.commitment_at then
      if v_new_commit is null and not v_task.is_draft then
        raise exception 'Commitment date is required.' using errcode = '22023', hint = 'commitment_at';
      end if;
      if v_new_commit is not null and v_new_commit < date_trunc('minute', (select task_date from public.tasks where id = p_task_id)) then
        raise exception 'Commitment date cannot be earlier than the task date.' using errcode = '22023', hint = 'commitment_at';
      end if;
      if not v_task.is_draft and v_reason is null then
        raise exception 'A reason is required when revising the commitment date.' using errcode = '22023', hint = 'commitment_reason';
      end if;
      if v_task.is_draft then
        update public.tasks set commitment_at = v_new_commit, original_commitment_at = v_new_commit where id = p_task_id;
      else
        update public.tasks set commitment_at = v_new_commit, commitment_revision_count = commitment_revision_count + 1 where id = p_task_id;
      end if;
      insert into public.task_commitment_history(task_id, old_commitment_at, new_commitment_at, reason, employee_id, created_by)
      values (p_task_id, v_task.commitment_at, v_new_commit, coalesce(v_reason, case when v_task.is_draft then 'Draft commitment' end), v_me, auth.uid());
      perform public.log_task_activity(p_task_id, case when v_task.is_draft then 'updated' else 'commitment_revised' end, 'commitment_at',
        public.fmt_ts(v_task.commitment_at), public.fmt_ts(v_new_commit), null, null, jsonb_build_object('reason', v_reason));
      if not v_task.is_draft then
        perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'commitment_revised', 'Commitment revised: ' || v_task.task_code,
          'New commitment ' || public.fmt_ts(v_new_commit) || coalesce(' - ' || v_reason, ''));
        perform public.notify_employee(v_task.assigned_from_id, p_task_id, 'commitment_revised', 'Commitment revised: ' || v_task.task_code,
          'New commitment ' || public.fmt_ts(v_new_commit) || coalesce(' - ' || v_reason, ''));
      end if;
    end if;
  end if;

  -- Assign a draft
  if coalesce((p_changes ->> 'is_draft')::boolean, true) = false and v_task.is_draft then
    select * into v_task from public.tasks where id = p_task_id;
    if v_task.assigned_to_id is null then
      raise exception 'Assigned To is required.' using errcode = '22023', hint = 'assigned_to_id';
    end if;
    if v_task.commitment_at is null then
      raise exception 'Commitment date is required.' using errcode = '22023', hint = 'commitment_at';
    end if;
    update public.tasks set is_draft = false, assigned_at = now(), original_commitment_at = commitment_at where id = p_task_id;
    perform public.log_task_activity(p_task_id, 'assigned', 'assigned_to_id', null, public.ref_label('assigned_to_id', v_task.assigned_to_id), null, v_task.assigned_to_id);
    perform public.notify_employee(v_task.assigned_to_id, p_task_id, 'task_assigned', 'New task assigned: ' || v_task.task_code,
      left(v_task.description, 160) || ' (due ' || public.fmt_ts(v_task.commitment_at) || ')');
    v_assigning := true;
  end if;

  -- Status
  if p_changes ? 'status_id' and nullif(p_changes ->> 'status_id','') is not null then
    perform public.change_task_status(p_task_id, (p_changes ->> 'status_id')::uuid, v_reason);
  end if;

  -- Remark
  if nullif(trim(p_changes ->> 'remark'), '') is not null then
    perform public.add_task_remark(p_task_id, p_changes ->> 'remark');
  end if;

  select * into v_task from public.tasks where id = p_task_id;
  return v_task;
end;
$$;

-- ---------------------------------------------------------------------
-- Remarks (append-only)
-- ---------------------------------------------------------------------
create or replace function public.add_task_remark(p_task_id uuid, p_text text, p_type text default 'remark')
returns public.task_comments language plpgsql security definer set search_path = public as $$
declare v_task public.tasks; v_c public.task_comments; v_me uuid := public.current_employee_id();
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.can_view_task(v_task) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  if not ((coalesce(v_task.assigned_to_id = v_me, false) and public.has_permission('task.edit')) or public.can_manage_task(v_task)) then
    raise exception 'You are not permitted to add remarks to this task.' using errcode = '42501';
  end if;
  if nullif(trim(p_text), '') is null then
    raise exception 'Remark cannot be empty.' using errcode = '22023', hint = 'remark';
  end if;
  insert into public.task_comments(task_id, employee_id, comment_text, comment_type, created_by)
  values (p_task_id, v_me, trim(p_text), coalesce(p_type, 'remark'), auth.uid()) returning * into v_c;
  update public.tasks set latest_remark = trim(p_text) where id = p_task_id;
  perform public.log_task_activity(p_task_id, 'remark_added', 'remark', v_task.latest_remark, trim(p_text));
  return v_c;
end;
$$;

-- ---------------------------------------------------------------------
-- Review workflow shortcuts
-- ---------------------------------------------------------------------
create or replace function public.submit_task_for_review(p_task_id uuid, p_remark text default null)
returns public.tasks language plpgsql security definer set search_path = public as $$
declare v_task public.tasks;
begin
  if nullif(trim(p_remark), '') is not null then perform public.add_task_remark(p_task_id, p_remark); end if;
  select * into v_task from public.tasks where id = p_task_id;
  if not v_task.requires_review or not public.app_setting('review_required', 'true')::boolean then
    return public.change_task_status(p_task_id, public.status_id_by_code('COMPLETED'), null);
  end if;
  return public.change_task_status(p_task_id, public.status_id_by_code('PENDING_REVIEW'), null);
end;
$$;

create or replace function public.review_task(p_task_id uuid, p_approve boolean, p_remark text default null)
returns public.tasks language plpgsql security definer set search_path = public as $$
declare v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.can_view_task(v_task) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  if (select status_category from public.task_statuses where id = v_task.status_id) <> 'review' then
    raise exception 'Task is not pending review.' using errcode = '22023';
  end if;
  if not (public.can_manage_task(v_task) and public.has_permission('task.review')) then
    raise exception 'You are not permitted to review this task.' using errcode = '42501';
  end if;
  if not p_approve and nullif(trim(p_remark), '') is null then
    raise exception 'A remark is required when returning a task.' using errcode = '22023', hint = 'remark';
  end if;
  if p_approve then
    return public.change_task_status(p_task_id, public.status_id_by_code('COMPLETED'), p_remark);
  end if;
  return public.change_task_status(p_task_id, public.status_id_by_code('IN_PROGRESS'), p_remark);
end;
$$;

-- ---------------------------------------------------------------------
-- Bulk, duplicate and delete
-- ---------------------------------------------------------------------
create or replace function public.bulk_update_tasks(p_task_ids uuid[], p_changes jsonb, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ok integer := 0; v_errors jsonb := '[]'::jsonb;
begin
  foreach v_id in array p_task_ids loop
    begin
      perform public.update_task(v_id, p_changes, p_reason);
      v_ok := v_ok + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object('task_id', v_id,
        'task_code', (select task_code from public.tasks where id = v_id), 'message', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('updated', v_ok, 'errors', v_errors);
end;
$$;

create or replace function public.duplicate_task(p_task_id uuid)
returns public.tasks language plpgsql security definer set search_path = public as $$
declare v_src public.tasks; v_new public.tasks;
begin
  select * into v_src from public.tasks where id = p_task_id;
  if not found or not public.can_view_task(v_src) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  v_new := public.create_task(jsonb_build_object(
    'company_id', v_src.company_id, 'unit_id', v_src.unit_id, 'department_id', v_src.department_id,
    'task_type_id', v_src.task_type_id, 'description', v_src.description, 'priority_id', v_src.priority_id,
    'assigned_to_id', v_src.assigned_to_id, 'requires_review', v_src.requires_review,
    'commitment_at', case when v_src.commitment_at > now() then v_src.commitment_at end), 'draft');
  perform public.log_task_activity(v_new.id, 'duplicated', null, v_src.task_code, v_new.task_code);
  return v_new;
end;
$$;

create or replace function public.delete_task(p_task_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.can_view_task(v_task) then
    raise exception 'Task not found or access denied.' using errcode = '42501';
  end if;
  if not (public.is_super_admin() or (v_task.is_draft and v_task.created_by = auth.uid())) then
    raise exception 'Only draft tasks can be deleted by their creator. Cancel assigned tasks instead.' using errcode = '42501';
  end if;
  delete from public.tasks where id = p_task_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Context for the signed-in user
-- ---------------------------------------------------------------------
create or replace function public.get_my_context()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.user_profiles p where p.id = auth.uid()),
    'employee', (select to_jsonb(e) || jsonb_build_object(
                   'company_name', c.company_name, 'unit_name', u.unit_name, 'department_name', d.department_name)
                 from public.employees e
                 left join public.companies c on c.id = e.company_id
                 left join public.units u on u.id = e.unit_id
                 left join public.departments d on d.id = e.department_id
                 where e.user_id = auth.uid()),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', r.role_code, 'name', r.role_name))
                       from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = auth.uid()), '[]'::jsonb),
    'permissions', coalesce((select jsonb_agg(distinct p.permission_code) from public.permissions p
                             where public.has_permission(p.permission_code)), '[]'::jsonb),
    'scopes', coalesce((select jsonb_agg(to_jsonb(s)) from public.user_access_scopes s where s.user_id = auth.uid()), '[]'::jsonb),
    'is_super_admin', public.is_super_admin());
$$;

create or replace function public.touch_last_login()
returns void language sql security definer set search_path = public as $$
  update public.user_profiles set last_login_at = now() where id = auth.uid();
$$;

-- Employees the current user may assign tasks to
create or replace function public.assignable_employees()
returns setof public.employees language sql stable security definer set search_path = public as $$
  select e.* from public.employees e
  where e.is_active and (
    e.id = public.current_employee_id()
    or (public.has_permission('task.assign') and (
         public.in_scope(e.company_id, e.unit_id, e.department_id)
      or public.is_reporting_manager_of(e.id)
      or e.id = (select reporting_manager_id from public.employees where id = public.current_employee_id()))))
  order by e.employee_name;
$$;

-- ---------------------------------------------------------------------
-- User administration (roles and scopes). Auth users are created by the
-- admin-users edge function; authorisation is enforced here.
-- ---------------------------------------------------------------------
create or replace function public.set_user_access(p_user_id uuid, p_role_ids uuid[], p_scopes jsonb, p_employee_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_scope jsonb; v_super uuid := (select id from public.roles where role_code = 'super_admin'); v_emp public.employees;
begin
  if not public.can_manage_user(p_user_id) then
    raise exception 'You are not permitted to manage this user.' using errcode = '42501';
  end if;
  if not public.is_super_admin() then
    if v_super = any(p_role_ids) or exists (select 1 from public.user_roles where user_id = p_user_id and role_id = v_super) then
      raise exception 'Only a Super Admin can grant or modify Super Admin access.' using errcode = '42501';
    end if;
    for v_scope in select * from jsonb_array_elements(coalesce(p_scopes, '[]'::jsonb)) loop
      if not public.in_scope((v_scope ->> 'company_id')::uuid, nullif(v_scope ->> 'unit_id','')::uuid, nullif(v_scope ->> 'department_id','')::uuid) then
        raise exception 'You can only grant access within your own scope.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if p_user_id = auth.uid() and not (v_super = any(p_role_ids)) and public.is_super_admin() then
    raise exception 'You cannot remove your own Super Admin role.' using errcode = '42501';
  end if;

  delete from public.user_roles where user_id = p_user_id;
  insert into public.user_roles(user_id, role_id, created_by) select p_user_id, unnest(p_role_ids), auth.uid();

  delete from public.user_access_scopes where user_id = p_user_id;
  insert into public.user_access_scopes(user_id, company_id, unit_id, department_id, created_by)
  select distinct p_user_id, (s ->> 'company_id')::uuid, nullif(s ->> 'unit_id','')::uuid, nullif(s ->> 'department_id','')::uuid, auth.uid()
  from jsonb_array_elements(coalesce(p_scopes, '[]'::jsonb)) s;

  if p_employee_id is not null then
    select * into v_emp from public.employees where id = p_employee_id;
    if not found then
      raise exception 'Employee not found.' using errcode = '22023', hint = 'employee_id';
    end if;
    if not public.is_super_admin() and (not public.in_scope(v_emp.company_id, v_emp.unit_id, v_emp.department_id)
        or (v_emp.user_id is not null and v_emp.user_id <> p_user_id)) then
      raise exception 'You cannot link this employee to the user.' using errcode = '42501', hint = 'employee_id';
    end if;
    update public.employees set user_id = null where user_id = p_user_id and id <> p_employee_id;
    update public.employees set user_id = p_user_id where id = p_employee_id;
  end if;
end;
$$;

-- New auth users get a profile, preferences, employee link and default Employee role/scope.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_emp public.employees;
begin
  insert into public.user_profiles(id, email, full_name, created_by)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), new.id)
  on conflict (id) do nothing;
  insert into public.notification_preferences(user_id) values (new.id) on conflict do nothing;
  update public.employees set user_id = new.id where lower(email) = lower(new.email) and user_id is null
  returning * into v_emp;
  if not exists (select 1 from public.user_roles where user_id = new.id) then
    insert into public.user_roles(user_id, role_id) select new.id, id from public.roles where role_code = 'employee';
  end if;
  if v_emp.id is not null and not exists (select 1 from public.user_access_scopes where user_id = new.id) then
    insert into public.user_access_scopes(user_id, company_id, unit_id, department_id)
    values (new.id, v_emp.company_id, v_emp.unit_id, v_emp.department_id);
  end if;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Function execution grants
revoke execute on function public.log_task_activity(uuid, text, text, text, text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.notify_employee(uuid, uuid, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.next_task_code(timestamptz) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
