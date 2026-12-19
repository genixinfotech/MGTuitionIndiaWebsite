-- Keep a readable name and email next to each user id.
-- Values are copied from public.profiles and stay in sync when a profile changes.
-- Safe to re-run.

create or replace function public.fill_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
  profile_name text;
  profile_email text;
  patch jsonb := '{}'::jsonb;
begin
  uid := nullif(to_jsonb(new) ->> tg_argv[0], '')::uuid;

  if uid is not null then
    select p.full_name, p.email
      into profile_name, profile_email
    from public.profiles p
    where p.id = uid;
  end if;

  patch := jsonb_build_object(
    tg_argv[1], coalesce(profile_name, ''),
    tg_argv[2], coalesce(profile_email, '')
  );
  new := jsonb_populate_record(new, patch);
  return new;
end;
$$;

revoke all on function public.fill_profile_identity() from public, anon, authenticated;

create or replace function private.ensure_identity_columns(
  table_name text,
  name_column text,
  email_column text
)
returns void
language plpgsql
as $$
begin
  if to_regclass('public.' || table_name) is null then
    return;
  end if;

  execute format(
    'alter table public.%I add column if not exists %I text not null default ''''',
    table_name,
    name_column
  );
  execute format(
    'alter table public.%I add column if not exists %I text not null default ''''',
    table_name,
    email_column
  );
end;
$$;

create or replace function private.ensure_identity_trigger(
  table_name text,
  id_column text,
  name_column text,
  email_column text
)
returns void
language plpgsql
as $$
declare
  trigger_name text := table_name || '_' || id_column || '_identity';
begin
  if to_regclass('public.' || table_name) is null then
    return;
  end if;

  execute format('drop trigger if exists %I on public.%I', trigger_name, table_name);
  execute format(
    'create trigger %I
       before insert or update of %I on public.%I
       for each row
       execute function public.fill_profile_identity(%L, %L, %L)',
    trigger_name,
    id_column,
    table_name,
    id_column,
    name_column,
    email_column
  );
end;
$$;

create or replace function private.backfill_identity_columns(
  table_name text,
  id_column text,
  name_column text,
  email_column text
)
returns void
language plpgsql
as $$
begin
  if to_regclass('public.' || table_name) is null then
    return;
  end if;

  execute format(
    'update public.%I t
        set %I = coalesce(p.full_name, ''''),
            %I = coalesce(p.email, '''')
       from public.profiles p
      where p.id = t.%I',
    table_name,
    name_column,
    email_column,
    id_column
  );
end;
$$;

-- Account tables keyed by the user id.
select private.ensure_identity_columns('parents', 'full_name', 'email');
select private.ensure_identity_columns('tutors', 'full_name', 'email');
select private.ensure_identity_columns('system_users', 'full_name', 'email');
select private.ensure_identity_columns('quality_managers', 'full_name', 'email');
select private.ensure_identity_columns('student_consultants', 'full_name', 'email');

-- Rows that point at a user id.
select private.ensure_identity_columns('students', 'parent_full_name', 'parent_email');
select private.ensure_identity_columns('students', 'user_full_name', 'user_email');
select private.ensure_identity_columns('batches', 'tutor_full_name', 'tutor_email');
select private.ensure_identity_columns('batches', 'quality_manager_full_name', 'quality_manager_email');
select private.ensure_identity_columns('tutor_schedule_slots', 'full_name', 'email');
select private.ensure_identity_columns('tutor_bank_details', 'full_name', 'email');
select private.ensure_identity_columns('tutor_pan_details', 'full_name', 'email');
select private.ensure_identity_columns('tutor_specializations', 'full_name', 'email');
select private.ensure_identity_columns('tutor_teaching_experience', 'full_name', 'email');
select private.ensure_identity_columns('tutor_qualifications', 'full_name', 'email');
select private.ensure_identity_columns('assessment_requests', 'parent_full_name', 'parent_email');
select private.ensure_identity_columns('assessment_requests', 'requested_by_full_name', 'requested_by_email');
select private.ensure_identity_columns('assessment_requests', 'assigned_expert_full_name', 'assigned_expert_email');
select private.ensure_identity_columns('web_assessment_requests', 'assigned_expert_full_name', 'assigned_expert_email');
select private.ensure_identity_columns('admissions', 'parent_full_name', 'parent_email');
select private.ensure_identity_columns('tuition_payments', 'parent_full_name', 'parent_email');
select private.ensure_identity_columns('app_settings', 'updated_by_full_name', 'updated_by_email');
select private.ensure_identity_columns('enquiries', 'user_full_name', 'user_email');

select private.backfill_identity_columns('parents', 'id', 'full_name', 'email');
select private.backfill_identity_columns('tutors', 'id', 'full_name', 'email');
select private.backfill_identity_columns('system_users', 'id', 'full_name', 'email');
select private.backfill_identity_columns('quality_managers', 'id', 'full_name', 'email');
select private.backfill_identity_columns('student_consultants', 'id', 'full_name', 'email');
select private.backfill_identity_columns('students', 'parent_id', 'parent_full_name', 'parent_email');
select private.backfill_identity_columns('students', 'user_id', 'user_full_name', 'user_email');
select private.backfill_identity_columns('batches', 'tutor_id', 'tutor_full_name', 'tutor_email');
select private.backfill_identity_columns('batches', 'quality_manager_id', 'quality_manager_full_name', 'quality_manager_email');
select private.backfill_identity_columns('tutor_schedule_slots', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('tutor_bank_details', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('tutor_pan_details', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('tutor_specializations', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('tutor_teaching_experience', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('tutor_qualifications', 'tutor_id', 'full_name', 'email');
select private.backfill_identity_columns('assessment_requests', 'parent_id', 'parent_full_name', 'parent_email');
select private.backfill_identity_columns('assessment_requests', 'requested_by', 'requested_by_full_name', 'requested_by_email');
select private.backfill_identity_columns('assessment_requests', 'assigned_expert_id', 'assigned_expert_full_name', 'assigned_expert_email');
select private.backfill_identity_columns('web_assessment_requests', 'assigned_expert_id', 'assigned_expert_full_name', 'assigned_expert_email');
select private.backfill_identity_columns('admissions', 'parent_id', 'parent_full_name', 'parent_email');
select private.backfill_identity_columns('tuition_payments', 'parent_id', 'parent_full_name', 'parent_email');
select private.backfill_identity_columns('app_settings', 'updated_by', 'updated_by_full_name', 'updated_by_email');
select private.backfill_identity_columns('enquiries', 'user_id', 'user_full_name', 'user_email');

select private.ensure_identity_trigger('parents', 'id', 'full_name', 'email');
select private.ensure_identity_trigger('tutors', 'id', 'full_name', 'email');
select private.ensure_identity_trigger('system_users', 'id', 'full_name', 'email');
select private.ensure_identity_trigger('quality_managers', 'id', 'full_name', 'email');
select private.ensure_identity_trigger('student_consultants', 'id', 'full_name', 'email');
select private.ensure_identity_trigger('students', 'parent_id', 'parent_full_name', 'parent_email');
select private.ensure_identity_trigger('students', 'user_id', 'user_full_name', 'user_email');
select private.ensure_identity_trigger('batches', 'tutor_id', 'tutor_full_name', 'tutor_email');
select private.ensure_identity_trigger('batches', 'quality_manager_id', 'quality_manager_full_name', 'quality_manager_email');
select private.ensure_identity_trigger('tutor_schedule_slots', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('tutor_bank_details', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('tutor_pan_details', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('tutor_specializations', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('tutor_teaching_experience', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('tutor_qualifications', 'tutor_id', 'full_name', 'email');
select private.ensure_identity_trigger('assessment_requests', 'parent_id', 'parent_full_name', 'parent_email');
select private.ensure_identity_trigger('assessment_requests', 'requested_by', 'requested_by_full_name', 'requested_by_email');
select private.ensure_identity_trigger('assessment_requests', 'assigned_expert_id', 'assigned_expert_full_name', 'assigned_expert_email');
select private.ensure_identity_trigger('web_assessment_requests', 'assigned_expert_id', 'assigned_expert_full_name', 'assigned_expert_email');
select private.ensure_identity_trigger('admissions', 'parent_id', 'parent_full_name', 'parent_email');
select private.ensure_identity_trigger('tuition_payments', 'parent_id', 'parent_full_name', 'parent_email');
select private.ensure_identity_trigger('app_settings', 'updated_by', 'updated_by_full_name', 'updated_by_email');
select private.ensure_identity_trigger('enquiries', 'user_id', 'user_full_name', 'user_email');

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
  update public.batches
     set quality_manager_full_name = new.full_name, quality_manager_email = new.email
   where quality_manager_id = new.id;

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

drop trigger if exists profiles_sync_identity_labels on public.profiles;
create trigger profiles_sync_identity_labels
  after update of full_name, email on public.profiles
  for each row
  execute function public.sync_profile_identity_labels();

drop function if exists private.ensure_identity_columns(text, text, text);
drop function if exists private.ensure_identity_trigger(text, text, text, text);
drop function if exists private.backfill_identity_columns(text, text, text, text);

notify pgrst, 'reload schema';
