-- Keep tuition payments and admissions when a parent or student account is removed.
-- The payment row stays, the account link is cleared, and the stored names remain.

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

  -- A cleared account link must not wipe the saved name and email.
  if uid is null then
    return new;
  end if;

  select p.full_name, p.email
    into profile_name, profile_email
  from public.profiles p
  where p.id = uid;

  patch := jsonb_build_object(
    tg_argv[1], coalesce(profile_name, ''),
    tg_argv[2], coalesce(profile_email, '')
  );
  new := jsonb_populate_record(new, patch);
  return new;
end;
$$;

revoke all on function public.fill_profile_identity() from public, anon, authenticated;

create or replace function public.fill_student_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sid bigint;
  student_name text;
  student_email text;
  patch jsonb := '{}'::jsonb;
begin
  sid := nullif(to_jsonb(new) ->> tg_argv[0], '')::bigint;

  if sid is null then
    return new;
  end if;

  select s.full_name, s.email
    into student_name, student_email
  from public.students s
  where s.id = sid;

  patch := jsonb_build_object(
    tg_argv[1], coalesce(student_name, ''),
    tg_argv[2], coalesce(student_email, '')
  );
  new := jsonb_populate_record(new, patch);
  return new;
end;
$$;

revoke all on function public.fill_student_identity() from public, anon, authenticated;

alter table public.tuition_payments
  add column if not exists student_full_name text not null default '';

alter table public.tuition_payments
  add column if not exists student_email text not null default '';

alter table public.admissions
  add column if not exists student_full_name text not null default '';

alter table public.admissions
  add column if not exists student_email text not null default '';

update public.tuition_payments p
   set student_full_name = coalesce(s.full_name, ''),
       student_email = coalesce(s.email, '')
  from public.students s
 where s.id = p.student_id;

update public.admissions a
   set student_full_name = coalesce(s.full_name, ''),
       student_email = coalesce(s.email, '')
  from public.students s
 where s.id = a.student_id;

drop trigger if exists tuition_payments_student_id_identity on public.tuition_payments;
create trigger tuition_payments_student_id_identity
  before insert or update of student_id on public.tuition_payments
  for each row
  execute function public.fill_student_identity('student_id', 'student_full_name', 'student_email');

drop trigger if exists admissions_student_id_identity on public.admissions;
create trigger admissions_student_id_identity
  before insert or update of student_id on public.admissions
  for each row
  execute function public.fill_student_identity('student_id', 'student_full_name', 'student_email');

do $$
declare
  rec record;
begin
  for rec in
    select n.nspname as schema_name, c.relname as table_name, con.conname
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where con.contype = 'f'
      and n.nspname = 'public'
      and c.relname in ('tuition_payments', 'admissions')
  loop
    execute format('alter table %I.%I drop constraint %I', rec.schema_name, rec.table_name, rec.conname);
  end loop;
end;
$$;

alter table public.tuition_payments
  alter column parent_id drop not null,
  alter column student_id drop not null;

alter table public.admissions
  alter column parent_id drop not null,
  alter column student_id drop not null;

alter table public.tuition_payments
  add constraint tuition_payments_parent_id_fkey
    foreign key (parent_id) references public.profiles (id) on delete set null,
  add constraint tuition_payments_student_id_fkey
    foreign key (student_id) references public.students (id) on delete set null;

alter table public.admissions
  add constraint admissions_parent_id_fkey
    foreign key (parent_id) references public.profiles (id) on delete set null,
  add constraint admissions_student_id_fkey
    foreign key (student_id) references public.students (id) on delete set null;

notify pgrst, 'reload schema';
