-- =====================================================================
-- Task view with computed monitoring fields, dashboard and report RPCs
-- =====================================================================

create or replace view public.v_tasks with (security_invoker = true) as
select
  t.*,
  c.company_name, c.company_code,
  u.unit_name, u.unit_code,
  d.department_name, d.department_code,
  tt.task_type_name,
  af.employee_name as assigned_from_name, af.employee_code as assigned_from_code,
  at.employee_name as assigned_to_name, at.employee_code as assigned_to_code,
  at.designation as assigned_to_designation, at.user_id as assigned_to_user_id,
  at.reporting_manager_id as assigned_to_manager_id,
  p.priority_name, p.priority_level, p.display_color as priority_color,
  s.status_name, s.status_code, s.status_category, s.display_color as status_color,
  ub.full_name as updated_by_name,
  cb.full_name as created_by_name,
  (not t.is_draft and s.status_category in ('open','review') and t.commitment_at < now()) as is_overdue,
  (not t.is_draft and s.status_category in ('open','review')
     and (t.commitment_at at time zone tz.v)::date = (now() at time zone tz.v)::date) as is_due_today,
  floor(extract(epoch from (coalesce(t.completed_at, t.cancelled_at, now()) - t.task_date)) / 60)::bigint as task_age_minutes,
  case when s.status_category in ('open','review') and t.commitment_at is not null
       then floor(extract(epoch from (t.commitment_at - now())) / 60)::bigint end as remaining_minutes,
  case when not t.is_draft and s.status_category in ('open','review') and t.commitment_at < now()
       then floor(extract(epoch from (now() - t.commitment_at)) / 60)::bigint end as overdue_minutes,
  case when t.completed_at is not null and t.original_commitment_at is not null
       then greatest(0, floor(extract(epoch from (t.completed_at - t.original_commitment_at)) / 60))::bigint end as completion_delay_minutes,
  case when not t.is_draft and s.status_category in ('open','review') and t.commitment_at < now() then
    case when now() - t.commitment_at < interval '1 day' then '< 1 day'
         when now() - t.commitment_at < interval '4 days' then '1-3 days'
         when now() - t.commitment_at < interval '8 days' then '4-7 days'
         when now() - t.commitment_at < interval '16 days' then '8-15 days'
         else '> 15 days' end end as overdue_bucket,
  (t.completed_at is not null and t.original_commitment_at is not null and t.completed_at <= t.original_commitment_at) as completed_on_time,
  (t.completed_at is not null and t.commitment_at is not null and t.completed_at <= t.commitment_at) as completed_on_time_revised,
  lower(concat_ws(' ', t.task_code, t.description, c.company_name, u.unit_name, d.department_name, tt.task_type_name,
    af.employee_name, at.employee_name, at.employee_code, p.priority_name, s.status_name, t.latest_remark)) as search_text
from public.tasks t
join public.companies c on c.id = t.company_id
left join public.units u on u.id = t.unit_id
left join public.departments d on d.id = t.department_id
left join public.task_types tt on tt.id = t.task_type_id
left join public.employees af on af.id = t.assigned_from_id
left join public.employees at on at.id = t.assigned_to_id
left join public.priorities p on p.id = t.priority_id
join public.task_statuses s on s.id = t.status_id
left join public.user_profiles ub on ub.id = t.updated_by
left join public.user_profiles cb on cb.id = t.created_by
cross join lateral (select coalesce(nullif(public.app_setting('timezone') #>> '{}', ''), 'Asia/Kolkata') as v) tz;

-- Names of comment/history authors (user_profiles is otherwise private)
create or replace view public.v_task_comments with (security_invoker = true) as
select c.*, e.employee_name, e.designation
from public.task_comments c left join public.employees e on e.id = c.employee_id;

create or replace view public.v_task_activity with (security_invoker = true) as
select h.*, e.employee_name
from public.task_activity_history h left join public.employees e on e.id = h.employee_id;

create or replace view public.v_task_commitments with (security_invoker = true) as
select h.*, e.employee_name
from public.task_commitment_history h left join public.employees e on e.id = h.employee_id;

-- ---------------------------------------------------------------------
-- Filtered task set used by dashboard and reports (RLS applies: invoker)
-- Filters: date_from, date_to (task_date), company_id, unit_id, department_id,
--          employee_id (assigned to), task_type_id, priority_id, status_id, mine (bool)
-- ---------------------------------------------------------------------
create or replace function public.filtered_tasks(p_filters jsonb default '{}'::jsonb)
returns setof public.v_tasks language sql stable security invoker set search_path = public as $$
  select * from public.v_tasks v
  where not v.is_draft
    and (nullif(p_filters ->> 'date_from','') is null or v.task_date >= (p_filters ->> 'date_from')::timestamptz)
    and (nullif(p_filters ->> 'date_to','') is null or v.task_date < (p_filters ->> 'date_to')::timestamptz)
    and (nullif(p_filters ->> 'company_id','') is null or v.company_id = (p_filters ->> 'company_id')::uuid)
    and (nullif(p_filters ->> 'unit_id','') is null or v.unit_id = (p_filters ->> 'unit_id')::uuid)
    and (nullif(p_filters ->> 'department_id','') is null or v.department_id = (p_filters ->> 'department_id')::uuid)
    and (nullif(p_filters ->> 'employee_id','') is null or v.assigned_to_id = (p_filters ->> 'employee_id')::uuid)
    and (nullif(p_filters ->> 'task_type_id','') is null or v.task_type_id = (p_filters ->> 'task_type_id')::uuid)
    and (nullif(p_filters ->> 'priority_id','') is null or v.priority_id = (p_filters ->> 'priority_id')::uuid)
    and (nullif(p_filters ->> 'status_id','') is null or v.status_id = (p_filters ->> 'status_id')::uuid)
    and (coalesce((p_filters ->> 'mine')::boolean, false) = false or v.assigned_to_id = public.current_employee_id());
$$;

create or replace function public.dashboard_metrics(p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text := coalesce(nullif(public.app_setting('timezone') #>> '{}', ''), 'Asia/Kolkata');
  v_today_start timestamptz := date_trunc('day', now() at time zone v_tz) at time zone v_tz;
  v_me uuid := public.current_employee_id();
  v_from timestamptz := coalesce(nullif(p_filters ->> 'date_from','')::timestamptz, v_today_start - interval '29 days');
  v_to timestamptz := coalesce(nullif(p_filters ->> 'date_to','')::timestamptz, v_today_start + interval '1 day');
  v_result jsonb;
begin
  with _dash as materialized (select * from public.filtered_tasks(p_filters))
  select jsonb_build_object(
    'summary', (select jsonb_build_object(
        'total', count(*),
        'created_today', count(*) filter (where task_date >= v_today_start),
        'assigned_to_me', count(*) filter (where assigned_to_id = v_me and status_category in ('open','review')),
        'not_started', count(*) filter (where status_code = 'NOT_STARTED'),
        'in_progress', count(*) filter (where status_code in ('IN_PROGRESS','REOPENED')),
        'on_hold', count(*) filter (where status_code = 'ON_HOLD'),
        'pending_review', count(*) filter (where status_category = 'review'),
        'due_today', count(*) filter (where is_due_today),
        'overdue', count(*) filter (where is_overdue),
        'completed', count(*) filter (where status_category = 'completed'),
        'cancelled', count(*) filter (where status_category = 'cancelled'),
        'completion_rate', round(100.0 * count(*) filter (where status_category = 'completed')
                           / nullif(count(*) filter (where status_category <> 'cancelled'), 0), 1),
        'on_time_rate', round(100.0 * count(*) filter (where completed_on_time)
                           / nullif(count(*) filter (where status_category = 'completed'), 0), 1),
        'on_time_rate_revised', round(100.0 * count(*) filter (where completed_on_time_revised)
                           / nullif(count(*) filter (where status_category = 'completed'), 0), 1))
      from _dash),
    'status_distribution', coalesce((select jsonb_agg(x order by x.display_order) from (
        select s.id, s.status_name as name, s.display_color as color, s.display_order, count(d.id) as value
        from public.task_statuses s left join _dash d on d.status_id = s.id
        where s.is_active group by s.id) x where x.value > 0), '[]'::jsonb),
    'daily_trend', coalesce((select jsonb_agg(x order by x.day) from (
        select to_char(g.day, 'YYYY-MM-DD') as day,
          (select count(*) from _dash d where (d.task_date at time zone v_tz)::date = g.day) as created,
          (select count(*) from _dash d where (d.completed_at at time zone v_tz)::date = g.day) as completed
        from generate_series((v_from at time zone v_tz)::date, ((v_to - interval '1 second') at time zone v_tz)::date, interval '1 day') g(day)) x), '[]'::jsonb),
    'department_performance', coalesce((select jsonb_agg(x order by x.total desc) from (
        select coalesce(department_name, 'Unassigned') as name, count(*) as total,
          count(*) filter (where status_category = 'completed') as completed,
          count(*) filter (where status_category in ('open','review')) as pending,
          count(*) filter (where is_overdue) as overdue
        from _dash where status_category <> 'cancelled' group by department_name) x), '[]'::jsonb),
    'employee_performance', coalesce((select jsonb_agg(x order by x.total desc) from (
        select assigned_to_id as id, coalesce(assigned_to_name, 'Unassigned') as name, count(*) as total,
          count(*) filter (where status_category = 'completed') as completed,
          count(*) filter (where status_category in ('open','review')) as pending,
          count(*) filter (where is_overdue) as overdue,
          round(100.0 * count(*) filter (where completed_on_time) / nullif(count(*) filter (where status_category = 'completed'), 0), 1) as on_time_rate
        from _dash where status_category <> 'cancelled' group by assigned_to_id, assigned_to_name limit 25) x), '[]'::jsonb),
    'priority_distribution', coalesce((select jsonb_agg(x order by x.level desc) from (
        select coalesce(priority_name, 'None') as name, coalesce(max(priority_color), '#94a3b8') as color,
          coalesce(max(priority_level), 0) as level, count(*) as value
        from _dash group by priority_name) x), '[]'::jsonb),
    'overdue_aging', (select jsonb_agg(jsonb_build_object('name', b, 'value',
        (select count(*) from _dash d where d.overdue_bucket = b)) order by ord)
        from unnest(array['< 1 day','1-3 days','4-7 days','8-15 days','> 15 days']) with ordinality as a(b, ord)),
    'weekly_trend', coalesce((select jsonb_agg(x order by x.period) from (
        select to_char(date_trunc('week', completed_at at time zone v_tz), 'YYYY-MM-DD') as period, count(*) as completed,
          count(*) filter (where completed_on_time) as on_time
        from _dash where completed_at is not null group by 1 order by 1 desc limit 12) x), '[]'::jsonb),
    'monthly_trend', coalesce((select jsonb_agg(x order by x.period) from (
        select to_char(date_trunc('month', completed_at at time zone v_tz), 'YYYY-MM') as period, count(*) as completed,
          count(*) filter (where completed_on_time) as on_time
        from _dash where completed_at is not null group by 1 order by 1 desc limit 12) x), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(x order by x.commitment_at) from (
        select id, task_code, description, assigned_to_name, commitment_at, priority_name, priority_color, status_name, status_color
        from _dash where status_category in ('open','review') and commitment_at >= now()
        order by commitment_at limit 10) x), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- Grouped performance report: p_group in ('employee','department','unit','company','task_type','priority')
create or replace function public.performance_report(p_filters jsonb default '{}'::jsonb, p_group text default 'employee')
returns table(group_id uuid, group_name text, total bigint, completed bigint, pending bigint, in_progress bigint,
  pending_review bigint, overdue bigint, cancelled bigint, completed_on_time bigint, completed_on_time_revised bigint,
  completion_rate numeric, on_time_rate numeric, on_time_rate_revised numeric, avg_completion_delay_hours numeric,
  commitment_revisions bigint)
language sql stable security invoker set search_path = public as $$
  with base as (
    select f.*,
      case p_group when 'department' then f.department_id when 'unit' then f.unit_id when 'company' then f.company_id
        when 'task_type' then f.task_type_id when 'priority' then f.priority_id else f.assigned_to_id end as gid,
      case p_group when 'department' then f.department_name when 'unit' then f.unit_name when 'company' then f.company_name
        when 'task_type' then f.task_type_name when 'priority' then f.priority_name else f.assigned_to_name end as gname
    from public.filtered_tasks(p_filters) f)
  select gid, coalesce(gname, 'Not specified'), count(*),
    count(*) filter (where status_category = 'completed'),
    count(*) filter (where status_category in ('open','review')),
    count(*) filter (where status_code in ('IN_PROGRESS','REOPENED')),
    count(*) filter (where status_category = 'review'),
    count(*) filter (where is_overdue),
    count(*) filter (where status_category = 'cancelled'),
    count(*) filter (where completed_on_time),
    count(*) filter (where completed_on_time_revised),
    round(100.0 * count(*) filter (where status_category = 'completed') / nullif(count(*) filter (where status_category <> 'cancelled'), 0), 1),
    round(100.0 * count(*) filter (where completed_on_time) / nullif(count(*) filter (where status_category = 'completed'), 0), 1),
    round(100.0 * count(*) filter (where completed_on_time_revised) / nullif(count(*) filter (where status_category = 'completed'), 0), 1),
    round(avg(completion_delay_minutes) / 60.0, 1),
    coalesce(sum(commitment_revision_count), 0)
  from base group by gid, gname order by count(*) desc;
$$;

-- ---------------------------------------------------------------------
-- Day-to-day history: task position for a date range, reconstructed from
-- the immutable history (no duplicate rows for carried-forward tasks).
-- ---------------------------------------------------------------------
create or replace function public.task_history_range(p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}'::jsonb)
returns table(
  task_id uuid, task_code text, task_date timestamptz, company_name text, unit_name text, department_name text,
  description text, assigned_from_name text, assigned_to_name text, priority_name text, priority_color text,
  original_commitment_at timestamptz, revised_commitment_at timestamptz,
  opening_status text, opening_status_color text, closing_status text, closing_status_color text, closing_category text,
  daily_remarks jsonb, updated_by_name text, updated_at timestamptz,
  is_carried_forward boolean, is_completed_in_range boolean, is_new_in_range boolean, is_overdue_at_close boolean,
  activity_count bigint)
language sql stable security invoker set search_path = public as $$
  with base as (
    select v.* from public.filtered_tasks(p_filters - 'date_from' - 'date_to') v
    where v.task_date < p_to),
  pos as (
    select b.*,
      (select h.new_ref from public.task_activity_history h where h.task_id = b.id and h.field_name = 'status_id'
         and h.created_at < p_from order by h.created_at desc limit 1) as open_status_id,
      (select h.new_ref from public.task_activity_history h where h.task_id = b.id and h.field_name = 'status_id'
         and h.created_at < p_to order by h.created_at desc limit 1) as close_status_id,
      (select ch.new_commitment_at from public.task_commitment_history ch where ch.task_id = b.id
         and ch.created_at < p_to order by ch.created_at desc limit 1) as commit_at_close,
      (select coalesce(jsonb_agg(jsonb_build_object('text', c.comment_text, 'by', e.employee_name, 'at', c.created_at)
                order by c.created_at), '[]'::jsonb)
         from public.task_comments c left join public.employees e on e.id = c.employee_id
         where c.task_id = b.id and c.created_at >= p_from and c.created_at < p_to) as remarks,
      (select h.created_at from public.task_activity_history h where h.task_id = b.id and h.created_at < p_to
         order by h.created_at desc limit 1) as last_change_at,
      (select e.employee_name from public.task_activity_history h left join public.employees e on e.id = h.employee_id
         where h.task_id = b.id and h.created_at < p_to order by h.created_at desc limit 1) as last_change_by,
      (select count(*) from public.task_activity_history h where h.task_id = b.id and h.created_at >= p_from and h.created_at < p_to) as acts
    from base b)
  select p.id, p.task_code, p.task_date, p.company_name, p.unit_name, p.department_name, p.description,
    p.assigned_from_name, p.assigned_to_name, p.priority_name, p.priority_color,
    p.original_commitment_at, p.commit_at_close,
    os.status_name, os.display_color, cs.status_name, cs.display_color, cs.status_category,
    p.remarks, p.last_change_by, p.last_change_at,
    (p.task_date < p_from and os.status_category in ('open','review')),
    exists (select 1 from public.task_activity_history h join public.task_statuses hs on hs.id = h.new_ref
            where h.task_id = p.id and h.field_name = 'status_id' and hs.status_category = 'completed'
              and h.created_at >= p_from and h.created_at < p_to),
    (p.task_date >= p_from),
    (cs.status_category in ('open','review') and p.commit_at_close < least(p_to, now())),
    p.acts
  from pos p
  left join public.task_statuses os on os.id = p.open_status_id
  left join public.task_statuses cs on cs.id = p.close_status_id
  where
    -- active during the range: created in range, open at the start, or touched in range
    p.task_date >= p_from or os.status_category in ('open','review') or p.acts > 0
  order by p.task_date desc;
$$;
