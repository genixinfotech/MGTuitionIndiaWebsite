-- Rename batch quality manager columns to student counsellor.

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'quality_manager_id'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'student_counsellor_id'
  ) then
    alter table public.batches rename column quality_manager_id to student_counsellor_id;
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'quality_manager_full_name'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'student_counsellor_full_name'
  ) then
    alter table public.batches rename column quality_manager_full_name to student_counsellor_full_name;
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'quality_manager_email'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'student_counsellor_email'
  ) then
    alter table public.batches rename column quality_manager_email to student_counsellor_email;
  end if;
end;
$$;

alter index if exists batches_quality_manager_id_idx
  rename to batches_student_counsellor_id_idx;

do $$
declare
  fk_name text;
begin
  for fk_name in
    select c.conname
    from pg_constraint c
    join pg_class rel on rel.oid = c.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    join pg_attribute att on att.attrelid = rel.oid and att.attnum = any (c.conkey)
    where nsp.nspname = 'public'
      and rel.relname = 'batches'
      and att.attname = 'student_counsellor_id'
      and c.contype = 'f'
  loop
    execute format(
      'alter table public.batches rename constraint %I to batches_student_counsellor_id_fkey',
      fk_name
    );
  end loop;
end;
$$;

drop trigger if exists batches_quality_manager_id_identity on public.batches;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'student_counsellor_full_name'
  ) and exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'fill_profile_identity'
  ) then
    execute 'drop trigger if exists batches_student_counsellor_id_identity on public.batches';
    execute $sql$
      create trigger batches_student_counsellor_id_identity
        before insert or update of student_counsellor_id on public.batches
        for each row
        execute function public.fill_profile_identity(
          'student_counsellor_id',
          'student_counsellor_full_name',
          'student_counsellor_email'
        )
    $sql$;
  end if;
end;
$$;

create or replace function public.sync_profile_identity_labels()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.full_name is not distinct from old.full_name
     and new.email is not distinct from old.email then
    return new;
  end if;

  update public.parents set full_name = new.full_name, email = new.email where id = new.id;
  update public.tutors set full_name = new.full_name, email = new.email where id = new.id;
  update public.system_users set full_name = new.full_name, email = new.email where id = new.id;

  if to_regclass('public.quality_managers') is not null then
    update public.quality_managers set full_name = new.full_name, email = new.email where id = new.id;
  end if;
  if to_regclass('public.student_consultants') is not null then
    update public.student_consultants set full_name = new.full_name, email = new.email where id = new.id;
  end if;

  update public.students
     set parent_full_name = new.full_name, parent_email = new.email
   where parent_id = new.id;
  update public.students
     set user_full_name = new.full_name, user_email = new.email
   where user_id = new.id;

  update public.batches
     set tutor_full_name = new.full_name, tutor_email = new.email
   where tutor_id = new.id;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'batches'
      and column_name = 'student_counsellor_id'
  ) then
    update public.batches
       set student_counsellor_full_name = new.full_name, student_counsellor_email = new.email
     where student_counsellor_id = new.id;
  end if;

  update public.tutor_schedule_slots set full_name = new.full_name, email = new.email where tutor_id = new.id;
  update public.tutor_bank_details set full_name = new.full_name, email = new.email where tutor_id = new.id;
  update public.tutor_pan_details set full_name = new.full_name, email = new.email where tutor_id = new.id;
  update public.tutor_specializations set full_name = new.full_name, email = new.email where tutor_id = new.id;
  update public.tutor_teaching_experience set full_name = new.full_name, email = new.email where tutor_id = new.id;
  update public.tutor_qualifications set full_name = new.full_name, email = new.email where tutor_id = new.id;

  update public.assessment_requests
     set parent_full_name = new.full_name, parent_email = new.email
   where parent_id = new.id;
  update public.assessment_requests
     set requested_by_full_name = new.full_name, requested_by_email = new.email
   where requested_by = new.id;
  update public.assessment_requests
     set assigned_expert_full_name = new.full_name, assigned_expert_email = new.email
   where assigned_expert_id = new.id;
  update public.web_assessment_requests
     set assigned_expert_full_name = new.full_name, assigned_expert_email = new.email
   where assigned_expert_id = new.id;

  update public.admissions
     set parent_full_name = new.full_name, parent_email = new.email
   where parent_id = new.id;
  update public.tuition_payments
     set parent_full_name = new.full_name, parent_email = new.email
   where parent_id = new.id;
  if to_regclass('public.app_settings') is not null then
    update public.app_settings
       set updated_by_full_name = new.full_name, updated_by_email = new.email
     where updated_by = new.id;
  end if;

  update public.enquiries
     set user_full_name = new.full_name, user_email = new.email
   where user_id = new.id;

  return new;
end;
$$;

revoke all on function public.sync_profile_identity_labels() from public, anon, authenticated;

create or replace function private.is_batch_tutor_or_qm(batch_row_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.batches b
    where b.id = batch_row_id
      and (
        b.student_counsellor_id = (select auth.uid())
        or b.tutor_id = (select auth.uid())
      )
  );
$$;

drop policy if exists "batches_select_staff_or_assigned" on public.batches;
create policy "batches_select_staff_or_assigned"
  on public.batches
  for select
  to authenticated
  using (
    private.is_staff()
    or student_counsellor_id = (select auth.uid())
    or tutor_id = (select auth.uid())
  );

notify pgrst, 'reload schema';
