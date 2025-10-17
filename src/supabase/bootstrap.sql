-- 1) Extensions & ownership
create extension if not exists pgcrypto;

alter schema public owner to postgres;

-- 2) Base privileges so PostgREST can see the schema/tables
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables    in schema public to anon, authenticated;
grant usage, select                   on all sequences in schema public to anon, authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated;

alter default privileges in schema public
  grant usage, select on sequences to anon, authenticated;

-- 3) Ensure expected defaults exist (UUID, timestamps)
-- HOSPITALS
alter table if exists public.hospitals
  alter column id set default gen_random_uuid(),
  alter column "createdAt" set default now();

-- PROFILES
alter table if exists public.profiles
  alter column "createdAt" set default now();

-- DEPARTMENTS
alter table if exists public.departments
  alter column id set default gen_random_uuid(),
  alter column "createdAt" set default now();

-- LEVELS
alter table if exists public.levels
  alter column id set default gen_random_uuid(),
  alter column "createdAt" set default now();

-- STAFF
alter table if exists public.staff
  alter column id set default gen_random_uuid(),
  alter column "createdAt" set default now();

-- 4) TURN ON RLS (locks down access)
alter table if exists public.profiles    enable row level security;
alter table if exists public.departments enable row level security;

-- 5) Clean slate: drop old policies if any (safe to re-create)
drop policy if exists "read own profile" on public.profiles;

drop policy if exists "read departments in my hospital" on public.departments;
drop policy if exists "insert department as admin/scheduler" on public.departments;
drop policy if exists "update department as admin/scheduler" on public.departments;
drop policy if exists "delete department as admin/scheduler" on public.departments;

-- 6) Minimal correct policies

-- PROFILES: a user can read only their own profile
create policy "read own profile"
on public.profiles
for select
using (id = auth.uid());

-- DEPARTMENTS: read by anyone in same hospital
create policy "read departments in my hospital"
on public.departments
for select
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p."hospitalId" = departments."hospitalId"
  )
);

-- DEPARTMENTS: write by admin/scheduler in same hospital
create policy "insert department as admin/scheduler"
on public.departments
for insert
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p."hospitalId" = departments."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "update department as admin/scheduler"
on public.departments
for update
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p."hospitalId" = departments."hospitalId"
      and p.role in ('admin','scheduler')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p."hospitalId" = departments."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "delete department as admin/scheduler"
on public.departments
for delete
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p."hospitalId" = departments."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

-- READ: anyone in the same hospital can see levels
CREATE POLICY "read levels in my hospital"
ON public.levels
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p."hospitalId" = levels."hospitalId"
  )
);

-- INSERT: only admin/scheduler in the same hospital
CREATE POLICY "insert level as admin/scheduler"
ON public.levels
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p."hospitalId" = levels."hospitalId"
      AND p.role IN ('admin','scheduler')
  )
);

-- UPDATE: only admin/scheduler in the same hospital
CREATE POLICY "update level as admin/scheduler"
ON public.levels
FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p."hospitalId" = levels."hospitalId"
      AND p.role IN ('admin','scheduler')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p."hospitalId" = levels."hospitalId"
      AND p.role IN ('admin','scheduler')
  )
);

-- DELETE: only admin/scheduler in the same hospital
CREATE POLICY "delete level as admin/scheduler"
ON public.levels
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p."hospitalId" = levels."hospitalId"
      AND p.role IN ('admin','scheduler')
  )
);

-- What department is the current user in (via their Profile -> Staff)?
create or replace function my_department_id()
returns uuid
language sql stable as $$
  select s."departmentId"
  from profiles p
  join staff s on s.id = p."staffId"
  where p.id = auth.uid()
  limit 1
$$;

-- Is the current user a SCHEDULER in the given department?
create or replace function is_scheduler_in_dept(dept uuid)
returns boolean
language sql stable as $$
  select exists (
    select 1
    from profiles p
    join staff s on s.id = p."staffId"
    where p.id = auth.uid()
      and p.role = 'scheduler'
      and s."departmentId" = dept
  );
$$;

alter table shift_templates  enable row level security;
alter table shift_demands    enable row level security;
alter table schedule_runs    enable row level security;
alter table assignments      enable row level security;
alter table unavailabilities enable row level security;

-- READ: anyone in same hospital can read (optional). If you want stricter, restrict to same dept.
create policy "read shift_templates same hospital"
on shift_templates for select
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_templates."hospitalId"
  )
);

-- INSERT/UPDATE/DELETE: only SCHEDULER of the same department
create policy "insert shift_templates as admin/scheduler"
on shift_templates for insert
with check (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_templates."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "update shift_templates as admin/scheduler"
on shift_templates for update
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_templates."hospitalId"
      and p.role in ('admin','scheduler')
  )
)
with check (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_templates."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "delete shift_templates as admin/scheduler"
on shift_templates for delete
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_templates."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

-- READ: anyone in same hospital can read shift_demands
create policy "read shift_demands same hospital"
on shift_demands for select
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_demands."hospitalId"
  )
);

-- INSERT/UPDATE/DELETE: only admin/scheduler in same hospital
create policy "insert shift_demands as admin/scheduler"
on shift_demands for insert
with check (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_demands."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "update shift_demands as admin/scheduler"
on shift_demands for update
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_demands."hospitalId"
      and p.role in ('admin','scheduler')
  )
)
with check (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_demands."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "delete shift_demands as admin/scheduler"
on shift_demands for delete
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = shift_demands."hospitalId"
      and p.role in ('admin','scheduler')
  )
);

create policy "scheduler insert schedule_runs in own dept"
on schedule_runs for insert
with check ( is_scheduler_in_dept(schedule_runs."departmentId") );

create policy "scheduler update schedule_runs in own dept"
on schedule_runs for update
using     ( is_scheduler_in_dept(schedule_runs."departmentId") )
with check( is_scheduler_in_dept(schedule_runs."departmentId") );

create policy "scheduler delete schedule_runs in own dept"
on schedule_runs for delete
using ( is_scheduler_in_dept(schedule_runs."departmentId") );

create policy "read assignments same hospital"
on assignments for select
using (
  exists (
    select 1 from profiles p
    where p.id = auth.uid()
      and p."hospitalId" = assignments."hospitalId"
  )
);

create policy "scheduler insert assignments in own dept"
on assignments for insert
with check ( is_scheduler_in_dept(assignments."departmentId") );

create policy "scheduler update assignments in own dept"
on assignments for update
using     ( is_scheduler_in_dept(assignments."departmentId") )
with check( is_scheduler_in_dept(assignments."departmentId") );

create policy "scheduler delete assignments in own dept"
on assignments for delete
using ( is_scheduler_in_dept(assignments."departmentId") );

-- Only allow SCHEDULERs to read unavailability of staff in their own department
create policy "scheduler read unavailability in own dept"
on unavailabilities for select
using (
  exists (
    select 1
    from profiles p
    join staff s on s.id = p."staffId"
    where p.id = auth.uid()
      and p.role = 'scheduler'
      and s."departmentId" = (
        select s2."departmentId"
        from staff s2
        where s2.id = unavailabilities."staffId"
        limit 1
      )
  )
);

grant usage on schema public to service_role;

grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines  in schema public to service_role;

alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines  to service_role;

