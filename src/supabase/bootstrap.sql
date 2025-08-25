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
