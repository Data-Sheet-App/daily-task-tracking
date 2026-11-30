-- Designation master (job titles picked on the employee form).
create table public.designations (
  id uuid primary key default gen_random_uuid(),
  designation_code text not null unique,
  designation_name text not null unique check (btrim(designation_name) <> ''),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create sequence if not exists public.designation_code_seq;
create trigger designations_audit_fields before insert or update on public.designations
  for each row execute function public.set_audit_fields();
create trigger designations_audit after insert or update or delete on public.designations
  for each row execute function public.audit_trigger();
create trigger designations_auto_code before insert on public.designations
  for each row execute function public.set_master_code('designation_code', 'DSG', 'designation_code_seq');

alter table public.designations enable row level security;
create policy designations_select on public.designations for select to authenticated
  using (public.is_active_user());
create policy designations_write on public.designations for all to authenticated
  using (public.has_permission('master.manage'))
  with check (public.has_permission('master.manage'));

grant select on public.designations to anon;
grant select, insert, update, delete on public.designations to authenticated, service_role;
grant usage, select on public.designation_code_seq to authenticated, service_role;

insert into public.designations(designation_name)
select distinct trim(designation) from public.employees where nullif(trim(designation), '') is not null
on conflict (designation_name) do nothing;

-- Renaming a designation renames it on the employees that hold it.
create or replace function public.cascade_designation_rename()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.designation_name is distinct from old.designation_name then
    update public.employees set designation = new.designation_name where designation = old.designation_name;
  end if;
  return new;
end;
$$;
revoke execute on function public.cascade_designation_rename() from public, anon, authenticated;
create trigger designations_cascade_rename after update of designation_name on public.designations
  for each row execute function public.cascade_designation_rename();
