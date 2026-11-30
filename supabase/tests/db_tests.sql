-- Database test suite. Run against a seeded local database:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db_tests.sql
-- Everything runs inside a transaction and is rolled back.
\set QUIET on
begin;
\o /dev/null

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.ok(p_cond boolean, p_name text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_name; end if;
  raise notice 'ok - %', p_name;
end $$;

create function pg_temp.throws(p_sql text, p_like text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_like || '%' then raise notice 'ok - %', p_name; return; end if;
    raise exception 'FAIL: % (unexpected error: %)', p_name, sqlerrm;
  end;
  raise exception 'FAIL: % (no error raised)', p_name;
end $$;

grant execute on all functions in schema pg_temp to authenticated;
create temp table t_users on commit drop as select email, id from auth.users;
grant select on t_users to authenticated;

-- ---------- Task creation & ID generation ----------
select pg_temp.login('manager@demo.local');
create temp table t_ctx on commit drop as
select (public.create_task(jsonb_build_object(
  'description', 'Test task A', 'company_id', e.company_id, 'unit_id', e.unit_id, 'department_id', e.department_id,
  'assigned_to_id', (select id from public.employees where employee_code = 'E004'),
  'commitment_at', now() + interval '2 days'), 'assign')).id as task_id
from public.employees e where e.employee_code = 'E003';
grant all on t_ctx to authenticated;

select pg_temp.ok((select task_code ~ ('^TSK-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD') || '-\d{4}$') from public.tasks where id = (select task_id from t_ctx)), 'task code format TSK-YYYYMMDD-NNNN');
select pg_temp.ok((select count(*) = count(distinct task_code) from public.tasks), 'task codes are unique');
select pg_temp.ok((select original_commitment_at = commitment_at from public.tasks where id = (select task_id from t_ctx)), 'original commitment baseline captured');
reset role;
select pg_temp.ok(exists (select 1 from public.notifications n join public.employees e on e.user_id = n.user_id where n.task_id = (select task_id from t_ctx) and e.employee_code = 'E004'), 'assignee notified on assignment');
select pg_temp.login('manager@demo.local');

-- ---------- Validation ----------
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','x','company_id',(select company_id from public.employees where employee_code='E003'),'unit_id',(select unit_id from public.employees where employee_code='E003'),'department_id',(select department_id from public.employees where employee_code='E003'),'commitment_at', now()+interval '1 day'),'assign')$q$, 'Assigned To', 'assign requires assignee');
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','x','company_id',(select company_id from public.employees where employee_code='E003'),'unit_id',(select unit_id from public.employees where employee_code='E003'),'department_id',(select department_id from public.employees where employee_code='E003'),'assigned_to_id',(select id from public.employees where employee_code='E004')),'assign')$q$, 'Commitment', 'assign requires commitment');
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','','company_id',(select company_id from public.employees where employee_code='E003'),'unit_id',(select unit_id from public.employees where employee_code='E003'),'department_id',(select department_id from public.employees where employee_code='E003')),'draft')$q$, 'description', 'description required even for drafts');
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','x','company_id',(select company_id from public.employees where employee_code='E003'),'unit_id',(select unit_id from public.employees where employee_code='E003'),'department_id',(select department_id from public.employees where employee_code='E003'),'task_date', now(),'assigned_to_id',(select id from public.employees where employee_code='E004'),'commitment_at', now()-interval '3 days'),'assign')$q$, 'earlier', 'commitment cannot precede task date');

-- ---------- Commitment revisions ----------
select pg_temp.throws($q$select public.update_task((select task_id from t_ctx), jsonb_build_object('commitment_at', now()+interval '5 days'), null)$q$, 'reason', 'commitment change requires reason');
select public.update_task((select task_id from t_ctx), jsonb_build_object('commitment_at', now() + interval '5 days'), 'Vendor delay');
select pg_temp.ok((select commitment_revision_count = 1 and original_commitment_at < commitment_at from public.tasks where id = (select task_id from t_ctx)), 'revision count incremented, original preserved');
select pg_temp.ok((select count(*) = 1 from public.task_commitment_history where task_id = (select task_id from t_ctx) and reason = 'Vendor delay'), 'commitment history row written');
select pg_temp.throws($q$select public.update_task((select task_id from t_ctx), jsonb_build_object('description','stale'), null, now() - interval '1 day')$q$, 'modified', 'optimistic concurrency rejects stale update');

-- ---------- Status transitions & review ----------
select pg_temp.login('employee@demo.local');
select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'IN_PROGRESS'));
select public.add_task_remark((select task_id from t_ctx), 'Working on it');
select pg_temp.ok((select latest_remark = 'Working on it' from public.tasks where id = (select task_id from t_ctx)), 'remark updates latest_remark');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'COMPLETED'))$q$, 'review', 'assignee cannot complete a review-required task directly');
select public.submit_task_for_review((select task_id from t_ctx), 'Done, please review');
select pg_temp.throws($q$select public.review_task((select task_id from t_ctx), true, null)$q$, 'permitted', 'assignee cannot approve own task');
select pg_temp.login('manager@demo.local');
select public.review_task((select task_id from t_ctx), true, 'Looks good');
select pg_temp.ok((select s.status_code = 'COMPLETED' and t.completed_at is not null from public.tasks t join public.task_statuses s on s.id = t.status_id where t.id = (select task_id from t_ctx)), 'manager approval completes task');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'IN_PROGRESS'))$q$, 'reopened', 'closed task must be reopened first');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'REOPENED'))$q$, 'reason', 'reopen requires reason');
select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'REOPENED'), 'Customer found issue');
select pg_temp.ok((select reopened_count = 1 and completed_at is null from public.tasks where id = (select task_id from t_ctx)), 'reopen clears completion and counts');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'CANCELLED'))$q$, 'reason', 'cancel requires reason');

-- ---------- Immutable history ----------
select pg_temp.throws($q$update public.task_comments set comment_text = 'tampered' where task_id = (select task_id from t_ctx)$q$, 'denied', 'remarks cannot be edited by API users');
select pg_temp.throws($q$delete from public.task_activity_history where task_id = (select task_id from t_ctx)$q$, 'denied', 'activity history cannot be deleted by API users');
select pg_temp.throws($q$update public.tasks set description = 'direct' where id = (select task_id from t_ctx)$q$, 'denied', 'tasks cannot be updated directly');
reset role;
select pg_temp.throws($q$update public.task_activity_history set new_value = 'x' where task_id = (select task_id from t_ctx)$q$, '', 'activity history append-only even for owner role');

-- ---------- RLS visibility & permissions ----------
select pg_temp.login('employee@demo.local');
select pg_temp.ok((select bool_and(assigned_to_id = public.current_employee_id() or assigned_from_id = public.current_employee_id() or created_by = auth.uid()) from public.v_tasks), 'employee sees only own tasks');
select pg_temp.ok(not public.has_permission('task.reassign'), 'employee lacks reassign permission');
select pg_temp.throws($q$insert into public.companies(company_code, company_name) values ('X','X')$q$, '', 'employee cannot write master data');
select pg_temp.ok((select count(*) = 0 from public.audit_logs), 'employee cannot read audit logs');
select pg_temp.login('viewer@demo.local');
select pg_temp.ok((select count(*) > 0 from public.v_tasks), 'viewer can read tasks in scope');
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','x','company_id',(select id from public.companies limit 1)),'draft')$q$, 'permitted', 'viewer cannot create tasks');
select pg_temp.login('admin@demo.local');
select pg_temp.throws($q$select public.set_user_access((select id from t_users where email='employee2@demo.local'), array[(select id from public.roles where role_code='super_admin')], '[]'::jsonb)$q$, 'Super Admin', 'admin cannot grant super admin');
select pg_temp.throws($q$select public.set_user_access((select id from t_users where email='superadmin@demo.local'), array[(select id from public.roles where role_code='employee')], '[]'::jsonb)$q$, 'permitted', 'admin cannot modify super admin access');
select pg_temp.throws($q$select public.set_user_access((select id from t_users where email='viewer@demo.local'), array[(select id from public.roles where role_code='employee')], '[]'::jsonb)$q$, 'permitted', 'admin cannot modify users outside their scope');
select pg_temp.throws($q$select public.set_user_access((select id from t_users where email='employee2@demo.local'), array[(select id from public.roles where role_code='employee')], (select jsonb_agg(jsonb_build_object('company_id', company_id, 'unit_id', unit_id, 'department_id', department_id)) from public.employees where employee_code='E005'), (select id from public.employees where employee_code='E004'))$q$, 'link', 'admin cannot link an employee owned by another user');
select pg_temp.ok((select count(*) = 0 from public.user_profiles where email in ('superadmin@demo.local','viewer@demo.local')), 'admin cannot list out-of-scope or super admin accounts');
update public.user_profiles set is_active = false where email = 'superadmin@demo.local';
select pg_temp.throws($q$update public.user_profiles set is_active = false where email = 'admin@demo.local'$q$, 'activation', 'admin cannot deactivate own account');
reset role;
select pg_temp.ok((select is_active from public.user_profiles where email = 'superadmin@demo.local'), 'admin cannot deactivate super admin');
update public.user_profiles set is_active = false where email = 'employee2@demo.local';
select pg_temp.login('employee2@demo.local');
select pg_temp.throws($q$update public.user_profiles set is_active = true where id = auth.uid()$q$, 'activation', 'deactivated user cannot reactivate self');

-- ---------- Unlinked / read-only users ----------
reset role;
update public.tasks set assigned_to_id = (select id from public.employees where employee_code = 'E009') where id = (select task_id from t_ctx);
select pg_temp.login('viewer@demo.local');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'IN_PROGRESS'), 'x')$q$, 'permitted', 'viewer assignee cannot change task status');
select pg_temp.throws($q$select public.add_task_remark((select task_id from t_ctx), 'x')$q$, 'permitted', 'viewer assignee cannot add remarks');
reset role;
update public.employees set user_id = null where employee_code = 'E009';
select pg_temp.login('viewer@demo.local');
select pg_temp.throws($q$select public.change_task_status((select task_id from t_ctx), (select id from public.task_statuses where status_code = 'IN_PROGRESS'), 'x')$q$, 'permitted', 'unlinked viewer cannot change task status');
select pg_temp.throws($q$insert into public.task_attachments(task_id, file_path, file_name) values ((select task_id from t_ctx), 'x/y', 'y')$q$, '', 'viewer cannot add attachments');
select pg_temp.login('manager@demo.local');
select pg_temp.throws($q$select public.create_task(jsonb_build_object('description','x','company_id',(select company_id from public.employees where employee_code='E003'),'assigned_to_id',(select id from public.employees where employee_code='E004'),'commitment_at', now()+interval '1 day'),'assign')$q$, 'access', 'task creation limited to unit/department scope');
select pg_temp.ok((select is_completed_in_range from public.task_history_range(now() - interval '1 day', now() + interval '1 day', '{}'::jsonb) where task_id = (select task_id from t_ctx)), 'reopened task still counted as completed in its completion period');

-- ---------- Overdue & metrics ----------
reset role;
select pg_temp.ok(not exists (select 1 from public.v_tasks v where v.is_overdue and v.status_category in ('completed','cancelled')), 'closed tasks never overdue');
select pg_temp.ok(not exists (select 1 from public.v_tasks v where v.is_overdue and v.commitment_at > now()), 'overdue only after commitment passes');
select pg_temp.login('manager@demo.local');
select pg_temp.ok((select (m -> 'summary' ->> 'total')::int = (select count(*) from public.v_tasks where not is_draft) from public.dashboard_metrics('{}'::jsonb) m), 'dashboard total matches visible non-draft tasks');
select pg_temp.ok((select (m -> 'summary' ->> 'overdue')::int = (select count(*) from public.v_tasks where is_overdue and not is_draft) from public.dashboard_metrics('{}'::jsonb) m), 'dashboard overdue matches view');

-- ---------- Reminder deduplication ----------
reset role;
select public.generate_task_reminders();
create temp table t_n on commit drop as select count(*) c from public.notifications;
select public.generate_task_reminders();
select pg_temp.ok((select count(*) from public.notifications) = (select c from t_n), 'reminders are deduplicated');
update public.application_settings set setting_value = '""' where setting_key = 'timezone';
select pg_temp.ok(public.next_task_code() ~ '^TSK-\d{8}-\d{4}$' and public.fmt_ts(now()) is not null, 'blank timezone falls back to default');

-- ---------- Audit scoping ----------
select pg_temp.login('manager@demo.local');
select public.create_task(jsonb_build_object('description','Hidden draft','company_id',e.company_id,'unit_id',e.unit_id,'department_id',e.department_id,'assigned_to_id',e.id,'commitment_at',now()+interval '1 day'),'draft')
  from public.employees e where e.user_id = auth.uid();
select pg_temp.login('admin@demo.local');
select pg_temp.ok((select count(*) = 0 from public.audit_logs where table_name = 'tasks' and new_data ->> 'description' = 'Hidden draft'), 'audit log hides tasks the admin cannot view');
select pg_temp.ok((select count(*) > 0 from public.audit_logs where table_name = 'tasks'), 'audit log shows visible tasks');

-- ---------- Review-exempt tasks ----------
select pg_temp.login('manager@demo.local');
create temp table t_ex on commit drop as
select (public.create_task(jsonb_build_object('description','Exempt','company_id',e.company_id,'unit_id',e.unit_id,'department_id',e.department_id,
  'assigned_to_id',(select id from public.employees where employee_code='E004'),'requires_review',false,'commitment_at',now()+interval '1 day'),'assign')).id
  from public.employees e where e.user_id = auth.uid();
grant select on t_ex to authenticated;
select pg_temp.login('employee@demo.local');
select pg_temp.throws($q$select public.change_task_status((select id from t_ex), public.status_id_by_code('PENDING_REVIEW'), null)$q$, 'does not require review', 'review-exempt task cannot be queued for review');

-- ---------- Auto-generated master codes ----------
select pg_temp.login('superadmin@demo.local');
insert into public.companies(company_name) values ('Auto Co A'), ('Auto Co B');
insert into public.departments(department_name, department_code) values ('Manual Dept', 'MAN-01');
select pg_temp.ok((select count(distinct company_code) = 2 and bool_and(company_code ~ '^CMP-\d{4}$') from public.companies where company_name like 'Auto Co %'), 'company codes are auto-generated and unique');
select pg_temp.ok(exists (select 1 from public.departments where department_code = 'MAN-01'), 'explicit codes are kept');
insert into public.units(company_id, unit_name) select id, 'Auto Unit' from public.companies where company_name = 'Auto Co A';
insert into public.employees(employee_name, company_id) select 'Auto Emp', id from public.companies where company_name = 'Auto Co A';
select pg_temp.ok((select unit_code ~ '^UNT-\d{4}$' from public.units where unit_name = 'Auto Unit') and (select employee_code ~ '^EMP-\d{4}$' from public.employees where employee_name = 'Auto Emp'), 'unit and employee codes are auto-generated');

select setval('public.department_code_seq', 9998);
insert into public.departments(department_name) values ('Dept 9999'), ('Dept 10000');
select pg_temp.ok((select array_agg(department_code order by department_code) from public.departments where department_name in ('Dept 9999','Dept 10000')) = array['DEP-10000','DEP-9999'], 'codes keep growing past 9999');
insert into public.companies(company_name, company_code) values ('Lower Co', 'cmp-' || lpad((select last_value + 1 from public.company_code_seq)::text, 4, '0'));
insert into public.companies(company_name) values ('Next Co');
select pg_temp.ok((select count(distinct lower(company_code)) = 2 from public.companies where company_name in ('Lower Co','Next Co')), 'generated codes avoid case-insensitive clashes');

insert into public.designations(designation_name) values ('Auto Designation');
select pg_temp.ok((select designation_code ~ '^DSG-\d{4}$' from public.designations where designation_name = 'Auto Designation'), 'designation codes are auto-generated');
update public.employees set designation = 'Auto Designation' where employee_name = 'Auto Emp';
update public.designations set designation_name = 'Renamed Designation' where designation_name = 'Auto Designation';
select pg_temp.ok((select designation from public.employees where employee_name = 'Auto Emp') = 'Renamed Designation', 'renaming a designation updates employees');
select pg_temp.throws($q$update public.designations set designation_name = '' where designation_name = 'Renamed Designation'$q$, 'check constraint', 'blank designation names are rejected');
select pg_temp.login('viewer@demo.local');
select pg_temp.throws($q$insert into public.designations(designation_name) values ('Viewer Designation')$q$, 'row-level security', 'viewer cannot add designations');

rollback;
\o
\echo 'All database tests passed.'
