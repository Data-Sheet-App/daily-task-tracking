-- =====================================================================
-- Reminders, realtime, attachments storage
-- =====================================================================

-- Generates deadline reminders. Idempotent: dedupe keys prevent duplicates.
create or replace function public.generate_task_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_tz text := coalesce(nullif(public.app_setting('timezone') #>> '{}', ''), 'Asia/Kolkata');
  v_today text := to_char(now() at time zone v_tz, 'YYYYMMDD');
  v_default_hours integer[] := coalesce(
    (select array_agg(x::integer) from jsonb_array_elements_text(public.app_setting('reminder_hours', '[24,1]')) x), array[24,1]);
  v_before integer;
  v_count integer := 0;
  r record;
begin
  for r in
    select t.id, t.task_code, t.description, t.commitment_at, t.assigned_to_id, t.assigned_from_id,
           e.user_id, coalesce(np.remind_before_hours, v_default_hours) as hours,
           coalesce(np.remind_at_deadline, true) as at_deadline,
           coalesce(np.daily_overdue_reminder, true) as overdue_daily
    from public.tasks t
    join public.task_statuses s on s.id = t.status_id and s.status_category in ('open','review')
    join public.employees e on e.id = t.assigned_to_id and e.user_id is not null
    left join public.notification_preferences np on np.user_id = e.user_id
    where not t.is_draft and t.commitment_at is not null
      and t.commitment_at < now() + interval '7 days'
  loop
    -- before-deadline reminders: send the tightest window that applies
    select min(h) into v_before from unnest(r.hours) h where r.commitment_at > now() and r.commitment_at <= now() + make_interval(hours => h);
    if v_before is not null then
      insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key)
      values (r.user_id, r.id, 'upcoming_commitment',
        'Due within ' || v_before || 'h: ' || r.task_code,
        left(r.description, 140) || ' (due ' || public.fmt_ts(r.commitment_at) || ')',
        'upcoming:' || r.id || ':' || v_before || ':' || extract(epoch from r.commitment_at)::bigint)
      on conflict (dedupe_key) do nothing;
      v_count := v_count + 1;
    end if;
    -- due today
    if (r.commitment_at at time zone v_tz)::date = (now() at time zone v_tz)::date and r.commitment_at > now() then
      insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key)
      values (r.user_id, r.id, 'due_today', 'Due today: ' || r.task_code, left(r.description, 140),
        'due_today:' || r.id || ':' || v_today)
      on conflict (dedupe_key) do nothing;
    end if;
    -- at deadline
    if r.at_deadline and r.commitment_at <= now() and r.commitment_at > now() - interval '1 day' then
      insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key)
      values (r.user_id, r.id, 'overdue', 'Commitment deadline reached: ' || r.task_code, left(r.description, 140),
        'deadline:' || r.id || ':' || extract(epoch from r.commitment_at)::bigint)
      on conflict (dedupe_key) do nothing;
    end if;
    -- daily overdue reminder (assignee + assigner)
    if r.overdue_daily and r.commitment_at < now() then
      insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key)
      values (r.user_id, r.id, 'overdue', 'Overdue: ' || r.task_code,
        left(r.description, 140) || ' (was due ' || public.fmt_ts(r.commitment_at) || ')',
        'overdue:' || r.id || ':' || r.user_id || ':' || v_today)
      on conflict (dedupe_key) do nothing;
      insert into public.notifications(user_id, task_id, notification_type, title, message, dedupe_key)
      select e2.user_id, r.id, 'overdue', 'Overdue (assigned by you): ' || r.task_code,
        left(r.description, 140), 'overdue:' || r.id || ':' || e2.user_id || ':' || v_today
      from public.employees e2 where e2.id = r.assigned_from_id and e2.user_id is not null and e2.user_id <> r.user_id
      on conflict (dedupe_key) do nothing;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.generate_task_reminders() from public, anon;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer language sql security definer set search_path = public as $$
  with u as (
    update public.notifications set is_read = true, read_at = now()
    where user_id = auth.uid() and not is_read and (p_ids is null or id = any(p_ids)) returning 1)
  select count(*)::integer from u;
$$;

-- Schedule reminders every 5 minutes when pg_cron is available.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('task-reminders', '*/5 * * * *', 'select public.generate_task_reminders()');
exception when others then
  raise notice 'pg_cron not available, schedule generate_task_reminders() externally: %', sqlerrm;
end $$;

-- Realtime
do $$
begin
  alter publication supabase_realtime add table public.tasks, public.notifications, public.task_comments;
exception when others then
  raise notice 'realtime publication not configured: %', sqlerrm;
end $$;

-- Attachments bucket: objects stored at <task_id>/<uuid>-<filename>
insert into storage.buckets (id, name, public, file_size_limit)
values ('task-attachments', 'task-attachments', false, 10485760)
on conflict (id) do nothing;

create policy task_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'task-attachments' and public.can_view_task_id(((storage.foldername(name))[1])::uuid));
create policy task_attachments_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'task-attachments' and public.can_update_task_id(((storage.foldername(name))[1])::uuid));
create policy task_attachments_remove on storage.objects for delete to authenticated
  using (bucket_id = 'task-attachments' and (owner_id = auth.uid()::text or public.is_super_admin()));

create or replace function public.log_attachment_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_task_activity(new.task_id, 'attachment_added', 'attachment', null, new.file_name);
  elsif exists (select 1 from public.tasks where id = old.task_id) then
    perform public.log_task_activity(old.task_id, 'attachment_removed', 'attachment', old.file_name, null);
  end if;
  return coalesce(new, old);
end;
$$;
create trigger task_attachments_activity after insert or delete on public.task_attachments
  for each row execute function public.log_attachment_activity();
