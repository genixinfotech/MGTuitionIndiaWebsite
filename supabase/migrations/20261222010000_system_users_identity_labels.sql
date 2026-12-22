-- India system_users was missing the name and email labels that the profile
-- identity trigger writes. Adding those columns lets tutor and staff name
-- updates save again.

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

alter table public.system_users
  add column if not exists full_name text not null default '';

alter table public.system_users
  add column if not exists email text not null default '';

update public.system_users s
   set full_name = coalesce(p.full_name, ''),
       email = coalesce(p.email, '')
  from public.profiles p
 where p.id = s.id;

drop trigger if exists system_users_id_identity on public.system_users;
create trigger system_users_id_identity
  before insert or update of id on public.system_users
  for each row
  execute function public.fill_profile_identity('id', 'full_name', 'email');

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

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'system_users'
      and column_name = 'full_name'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'system_users'
      and column_name = 'email'
  ) then
    update public.system_users set full_name = new.full_name, email = new.email where id = new.id;
  end if;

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

notify pgrst, 'reload schema';
