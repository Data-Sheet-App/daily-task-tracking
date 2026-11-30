-- Auto-generate master data codes (CMP-0001, UNT-0001, DEP-0001, EMP-0001, STS-0001) when none is supplied.
create sequence if not exists public.company_code_seq;
create sequence if not exists public.unit_code_seq;
create sequence if not exists public.department_code_seq;
create sequence if not exists public.employee_code_seq;
create sequence if not exists public.status_code_seq;

create or replace function public.set_master_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col text := tg_argv[0];
  v_prefix text := tg_argv[1];
  v_seq text := tg_argv[2];
  v_code text;
  v_n text;
  v_taken boolean;
begin
  if nullif(trim(to_jsonb(new) ->> v_col), '') is not null then
    return new;
  end if;
  loop
    v_n := nextval(format('public.%I', v_seq))::text;
    v_code := v_prefix || '-' || lpad(v_n, greatest(4, length(v_n)), '0');
    execute format('select exists (select 1 from public.%I where lower(%I) = lower($1))', tg_table_name, v_col)
      into v_taken using v_code;
    exit when not v_taken;
  end loop;
  return jsonb_populate_record(new, jsonb_build_object(v_col, v_code));
end;
$$;

revoke execute on function public.set_master_code() from public, anon, authenticated;

create trigger companies_auto_code before insert on public.companies
  for each row execute function public.set_master_code('company_code', 'CMP', 'company_code_seq');
create trigger units_auto_code before insert on public.units
  for each row execute function public.set_master_code('unit_code', 'UNT', 'unit_code_seq');
create trigger departments_auto_code before insert on public.departments
  for each row execute function public.set_master_code('department_code', 'DEP', 'department_code_seq');
create trigger employees_auto_code before insert on public.employees
  for each row execute function public.set_master_code('employee_code', 'EMP', 'employee_code_seq');
create trigger task_statuses_auto_code before insert on public.task_statuses
  for each row execute function public.set_master_code('status_code', 'STS', 'status_code_seq');
