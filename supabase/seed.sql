-- =====================================================================
-- Demo data for local development (NOT for production).
-- All demo users use the password: Demo@1234
-- =====================================================================

-- Companies / units / departments
insert into public.companies(id, company_code, company_name, display_order) values
  ('10000000-0000-0000-0000-000000000001', 'ACME', 'Acme Industries Ltd', 1),
  ('10000000-0000-0000-0000-000000000002', 'ZEN', 'Zenith Logistics Pvt Ltd', 2);

insert into public.units(id, company_id, unit_code, unit_name, location, display_order) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'HYD', 'Hyderabad Plant', 'Hyderabad', 1),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'BLR', 'Bengaluru Office', 'Bengaluru', 2),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'CHN', 'Chennai Hub', 'Chennai', 1);

insert into public.departments(id, department_code, department_name, display_order) values
  ('30000000-0000-0000-0000-000000000001', 'OPS', 'Operations', 1),
  ('30000000-0000-0000-0000-000000000002', 'FIN', 'Finance', 2),
  ('30000000-0000-0000-0000-000000000003', 'HR', 'Human Resources', 3),
  ('30000000-0000-0000-0000-000000000004', 'IT', 'Information Technology', 4),
  ('30000000-0000-0000-0000-000000000005', 'QA', 'Quality', 5),
  ('30000000-0000-0000-0000-000000000006', 'MNT', 'Maintenance', 6);

insert into public.department_unit_mappings(department_id, company_id, unit_id)
select d.id, u.company_id, u.id from public.departments d cross join public.units u
where (u.unit_code = 'HYD' and d.department_code in ('OPS','FIN','HR','QA','MNT'))
   or (u.unit_code = 'BLR' and d.department_code in ('FIN','HR','IT'))
   or (u.unit_code = 'CHN' and d.department_code in ('OPS','FIN','IT'));

-- Employees
insert into public.employees(id, employee_code, employee_name, company_id, unit_id, department_id, designation, reporting_manager_id, email, mobile_number) values
  ('40000000-0000-0000-0000-000000000001','E001','Ravi Kumar','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Managing Director',null,'superadmin@demo.local','9000000001'),
  ('40000000-0000-0000-0000-000000000002','E002','Anita Sharma','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000004','Admin Manager','40000000-0000-0000-0000-000000000001','admin@demo.local','9000000002'),
  ('40000000-0000-0000-0000-000000000003','E003','Suresh Reddy','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Head - Operations','40000000-0000-0000-0000-000000000001','manager@demo.local','9000000003'),
  ('40000000-0000-0000-0000-000000000004','E004','Priya Nair','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Operations Executive','40000000-0000-0000-0000-000000000003','employee@demo.local','9000000004'),
  ('40000000-0000-0000-0000-000000000005','E005','Arjun Patel','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Shift Supervisor','40000000-0000-0000-0000-000000000003','employee2@demo.local','9000000005'),
  ('40000000-0000-0000-0000-000000000006','E006','Meena Iyer','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005','Quality Engineer','40000000-0000-0000-0000-000000000003',null,'9000000006'),
  ('40000000-0000-0000-0000-000000000007','E007','Karthik Rao','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000006','Maintenance Lead','40000000-0000-0000-0000-000000000003',null,'9000000007'),
  ('40000000-0000-0000-0000-000000000008','E008','Lakshmi Devi','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','Accounts Officer','40000000-0000-0000-0000-000000000002',null,'9000000008'),
  ('40000000-0000-0000-0000-000000000009','E009','Vikram Singh','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000001','Hub Manager','40000000-0000-0000-0000-000000000001','viewer@demo.local','9000000009'),
  ('40000000-0000-0000-0000-000000000010','E010','Deepa Menon','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000003','HR Executive','40000000-0000-0000-0000-000000000002',null,'9000000010');

-- Auth users (trigger creates profiles, links employees by email, default role + scope)
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
  email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('Demo@1234', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(), '', '', '', ''
from (values
  ('50000000-0000-0000-0000-000000000001'::uuid, 'superadmin@demo.local', 'Ravi Kumar'),
  ('50000000-0000-0000-0000-000000000002'::uuid, 'admin@demo.local', 'Anita Sharma'),
  ('50000000-0000-0000-0000-000000000003'::uuid, 'manager@demo.local', 'Suresh Reddy'),
  ('50000000-0000-0000-0000-000000000004'::uuid, 'employee@demo.local', 'Priya Nair'),
  ('50000000-0000-0000-0000-000000000005'::uuid, 'employee2@demo.local', 'Arjun Patel'),
  ('50000000-0000-0000-0000-000000000006'::uuid, 'viewer@demo.local', 'Vikram Singh')) as u(id, email, name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u where u.email like '%@demo.local';

-- Roles and scopes
delete from public.user_roles where user_id in (select id from auth.users where email like '%@demo.local');
insert into public.user_roles(user_id, role_id)
select u.id, r.id from auth.users u join public.roles r on r.role_code = case u.email
  when 'superadmin@demo.local' then 'super_admin' when 'admin@demo.local' then 'admin'
  when 'manager@demo.local' then 'manager' when 'viewer@demo.local' then 'viewer' else 'employee' end
where u.email like '%@demo.local';

delete from public.user_access_scopes where user_id in (select id from auth.users where email like '%@demo.local');
insert into public.user_access_scopes(user_id, company_id, unit_id, department_id) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', null, null),
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', null, null),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', null, null),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', null),
  ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', null, null),
  ('50000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000002', null, null);

update public.application_settings set setting_value = '"Acme Group"' where setting_key = 'company_name';

-- Sample tasks, created through the real task functions while impersonating demo users,
-- then shifted back in time to produce realistic history.
do $$
declare
  v_manager uuid := '50000000-0000-0000-0000-000000000003';
  v_emp_user uuid := '50000000-0000-0000-0000-000000000004';
  v_emp2_user uuid := '50000000-0000-0000-0000-000000000005';
  v_types uuid[] := array(select id from public.task_types order by display_order);
  v_prios uuid[] := array(select id from public.priorities order by display_order);
  v_assignees uuid[] := array['40000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-000000000005',
                              '40000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000007']::uuid[];
  v_depts uuid[] := array['30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',
                          '30000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000006']::uuid[];
  v_desc text[] := array[
    'Prepare daily production summary and share with plant head',
    'Follow up with vendor on pending spare parts delivery',
    'Conduct safety walk-through of packing line and log observations',
    'Reconcile shift attendance with biometric records',
    'Update SOP document for raw material inspection',
    'Calibrate weighing scales in dispatch area',
    'Review customer complaint #4471 and prepare CAPA',
    'Organise toolbox talk on fire safety for night shift',
    'Verify preventive maintenance checklist for boiler',
    'Compile weekly OEE report for management review',
    'Coordinate with logistics for urgent dispatch to Pune',
    'Close open audit observations from internal audit',
    'Train new operators on line changeover procedure',
    'Prepare monthly scrap analysis and reduction plan',
    'Check stock levels of critical consumables'];
  v_task public.tasks;
  v_offset integer;
  v_idx integer;
  v_user uuid;
  i integer;
begin
  alter table public.task_activity_history disable trigger task_activity_history_immutable;
  alter table public.task_commitment_history disable trigger task_commitment_history_immutable;
  alter table public.task_comments disable trigger task_comments_immutable;

  for i in 1..36 loop
    v_idx := 1 + (i % 4);
    v_offset := (i * 7) % 26;   -- days in the past
    perform set_config('request.jwt.claims', json_build_object('sub', v_manager, 'role', 'authenticated',
      'email', 'manager@demo.local')::text, true);
    v_task := public.create_task(jsonb_build_object(
      'company_id', '10000000-0000-0000-0000-000000000001',
      'unit_id', '20000000-0000-0000-0000-000000000001',
      'department_id', v_depts[v_idx],
      'task_type_id', v_types[1 + (i % array_length(v_types, 1))],
      'description', v_desc[1 + (i % array_length(v_desc, 1))],
      'assigned_to_id', v_assignees[v_idx],
      'priority_id', v_prios[1 + (i % 4)],
      'commitment_at', now() + make_interval(days => 1 + (i % 5), hours => (i % 6)),
      'remark', case when i % 3 = 0 then 'Please treat as priority for this week.' end), 'assign');

    v_user := case v_assignees[v_idx] when '40000000-0000-0000-0000-000000000004' then v_emp_user
                                       when '40000000-0000-0000-0000-000000000005' then v_emp2_user else null end;
    -- progress by assignee (where the assignee has a login), otherwise by the manager
    perform set_config('request.jwt.claims', json_build_object('sub', coalesce(v_user, v_manager), 'role', 'authenticated')::text, true);
    if i % 6 <> 0 then
      perform public.change_task_status(v_task.id, public.status_id_by_code('IN_PROGRESS'));
      perform public.add_task_remark(v_task.id, 'Work started, initial checks done.');
    end if;
    if i % 5 = 1 then
      perform public.update_task(v_task.id, jsonb_build_object('commitment_at', v_task.commitment_at + interval '2 days'),
        'Waiting for inputs from another department');
    end if;
    if i % 4 = 0 then
      perform public.submit_task_for_review(v_task.id, 'Completed, please review.');
      perform set_config('request.jwt.claims', json_build_object('sub', v_manager, 'role', 'authenticated')::text, true);
      if i % 8 = 0 then
        perform public.review_task(v_task.id, true, 'Verified. Good work.');
      end if;
    elsif i % 7 = 0 then
      perform public.change_task_status(v_task.id, public.status_id_by_code('ON_HOLD'), 'Awaiting material');
    elsif i % 11 = 0 then
      perform set_config('request.jwt.claims', json_build_object('sub', v_manager, 'role', 'authenticated')::text, true);
      perform public.change_task_status(v_task.id, public.status_id_by_code('CANCELLED'), 'No longer required');
    end if;

    -- shift the whole task back in time; later steps get increasing offsets
    update public.tasks set
      task_date = task_date - make_interval(days => v_offset),
      created_at = created_at - make_interval(days => v_offset),
      assigned_at = assigned_at - make_interval(days => v_offset),
      started_at = started_at - make_interval(days => greatest(v_offset - 1, 0)),
      submitted_at = submitted_at - make_interval(days => greatest(v_offset - 3, 0)),
      completed_at = completed_at - make_interval(days => greatest(v_offset - 3, 0)),
      cancelled_at = cancelled_at - make_interval(days => greatest(v_offset - 2, 0)),
      original_commitment_at = original_commitment_at - make_interval(days => v_offset),
      commitment_at = commitment_at - make_interval(days => v_offset)
    where id = v_task.id;
    update public.task_activity_history set created_at = created_at - make_interval(days =>
      case when action in ('created','assigned') then v_offset
           when action in ('status_changed','remark_added') then greatest(v_offset - 1, 0)
           when action = 'cancelled' then greatest(v_offset - 2, 0)
           else greatest(v_offset - 3, 0) end) where task_id = v_task.id;
    update public.task_comments set created_at = created_at - make_interval(days => greatest(v_offset - 1, 0)) where task_id = v_task.id;
    update public.task_commitment_history set created_at = created_at - make_interval(days =>
      case when reason = 'Initial commitment' then v_offset else greatest(v_offset - 1, 0) end),
      old_commitment_at = old_commitment_at - make_interval(days => v_offset),
      new_commitment_at = new_commitment_at - make_interval(days => v_offset) where task_id = v_task.id;
  end loop;

  alter table public.task_activity_history enable trigger task_activity_history_immutable;
  alter table public.task_commitment_history enable trigger task_commitment_history_immutable;
  alter table public.task_comments enable trigger task_comments_immutable;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Rebuild task codes so they match the (shifted) task dates
update public.tasks t set task_code = x.code from (
  select id, 'TSK-' || to_char(task_date at time zone 'Asia/Kolkata', 'YYYYMMDD') || '-' ||
    lpad(row_number() over (partition by (task_date at time zone 'Asia/Kolkata')::date order by task_date)::text, 4, '0') as code
  from public.tasks) x where x.id = t.id;
delete from public.task_number_counters;
insert into public.task_number_counters(counter_date, last_value)
select (task_date at time zone 'Asia/Kolkata')::date, count(*) from public.tasks group by 1;

delete from public.notifications where dedupe_key is null and created_at < now() - interval '1 minute';
select public.generate_task_reminders();
