-- Allow admins and superadmins to edit a tutor's weekly availability.

create schema if not exists private;

create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and replace(role::text, '_', '-') = 'superadmin'
  );
$$;

revoke all on function private.is_superadmin() from public;
grant execute on function private.is_superadmin() to authenticated;

create or replace function private.is_admin_or_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and replace(role::text, '_', '-') in ('admin', 'superadmin')
  );
$$;

revoke all on function private.is_admin_or_superadmin() from public;
grant execute on function private.is_admin_or_superadmin() to authenticated;

drop policy if exists "tutor_schedule_slots_insert_own" on public.tutor_schedule_slots;
create policy "tutor_schedule_slots_insert_own"
  on public.tutor_schedule_slots
  for insert
  to authenticated
  with check (
    tutor_id = (select auth.uid())
    or private.is_admin_or_superadmin()
  );

drop policy if exists "tutor_schedule_slots_update_own" on public.tutor_schedule_slots;
create policy "tutor_schedule_slots_update_own"
  on public.tutor_schedule_slots
  for update
  to authenticated
  using (
    tutor_id = (select auth.uid())
    or private.is_admin_or_superadmin()
  )
  with check (
    tutor_id = (select auth.uid())
    or private.is_admin_or_superadmin()
  );

drop policy if exists "tutor_schedule_slots_delete_own" on public.tutor_schedule_slots;
create policy "tutor_schedule_slots_delete_own"
  on public.tutor_schedule_slots
  for delete
  to authenticated
  using (
    tutor_id = (select auth.uid())
    or private.is_admin_or_superadmin()
  );
