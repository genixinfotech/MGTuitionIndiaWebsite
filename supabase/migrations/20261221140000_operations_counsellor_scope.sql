-- Scope Student Counsellor batch and session access to assigned batches.
-- Admin and other non-consultant staff keep full operations access.

create or replace function private.is_operations_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select private.is_staff() and not private.is_student_consultant();
$$;

revoke all on function private.is_operations_staff() from public;
grant execute on function private.is_operations_staff() to authenticated;

drop policy if exists "batches_select_staff_or_assigned" on public.batches;
create policy "batches_select_staff_or_assigned"
  on public.batches
  for select
  to authenticated
  using (
    private.is_operations_staff()
    or student_counsellor_id = (select auth.uid())
    or tutor_id = (select auth.uid())
  );

drop policy if exists "batches_write_staff" on public.batches;
create policy "batches_write_staff"
  on public.batches
  for all
  to authenticated
  using (private.is_operations_staff())
  with check (private.is_operations_staff());

drop policy if exists "batch_students_select_staff_or_assigned" on public.batch_students;
create policy "batch_students_select_staff_or_assigned"
  on public.batch_students
  for select
  to authenticated
  using (
    private.is_operations_staff()
    or private.is_batch_tutor_or_qm(batch_id)
    or exists (
      select 1
      from public.students s
      where s.id = student_id
        and (
          s.user_id = (select auth.uid())
          or s.parent_id = (select auth.uid())
        )
    )
  );

drop policy if exists "batch_students_write_staff" on public.batch_students;
create policy "batch_students_write_staff"
  on public.batch_students
  for all
  to authenticated
  using (private.is_operations_staff())
  with check (private.is_operations_staff());

create or replace function private.can_read_session(session_row_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sessions s
    join public.students st on st.id = s.student_id
    where s.id = session_row_id
      and (
        st.user_id = (select auth.uid())
        or st.parent_id = (select auth.uid())
      )
  )
  or exists (
    select 1
    from public.sessions s
    where s.id = session_row_id
      and private.is_batch_tutor_or_qm(s.batch_id)
  )
  or private.is_operations_staff();
$$;

create or replace function private.can_manage_session(session_row_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sessions s
    join public.batches b on b.id = s.batch_id
    where s.id = session_row_id
      and b.tutor_id = (select auth.uid())
  )
  or private.is_operations_staff();
$$;

drop policy if exists "sessions_delete_staff" on public.sessions;
create policy "sessions_delete_staff"
  on public.sessions
  for delete
  to authenticated
  using (private.is_operations_staff());

notify pgrst, 'reload schema';
