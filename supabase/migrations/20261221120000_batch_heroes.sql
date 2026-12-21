-- Batch heroes catalog. Superadmins create heroes and map them to subjects.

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

create table if not exists public.batch_heroes (
  id bigint generated always as identity primary key,
  name text not null,
  full_name text not null,
  field text not null default '',
  subjects text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batch_heroes_name_not_blank check (length(trim(name)) > 0),
  constraint batch_heroes_full_name_not_blank check (length(trim(full_name)) > 0),
  constraint batch_heroes_subjects_not_empty check (cardinality(subjects) > 0)
);

create unique index if not exists batch_heroes_name_lower_idx
  on public.batch_heroes (lower(name));

create index if not exists batch_heroes_subjects_idx
  on public.batch_heroes using gin (subjects);

drop trigger if exists batch_heroes_set_updated_at on public.batch_heroes;
create trigger batch_heroes_set_updated_at
  before update on public.batch_heroes
  for each row
  execute function public.set_updated_at();

insert into public.batch_heroes (name, full_name, field, subjects)
select seed.name, seed.full_name, seed.field, seed.subjects
from (
  values
    ('Raman', 'C. V. Raman', 'Physics', array['Physics', 'Science']::text[]),
    ('Chandra', 'Subrahmanyan Chandrasekhar', 'Physics', array['Physics']::text[]),
    ('Einstein', 'Albert Einstein', 'Physics', array['Physics', 'Science']::text[]),
    ('Curie', 'Marie Curie', 'Chemistry', array['Chemistry', 'Science']::text[]),
    ('Pauling', 'Linus Pauling', 'Chemistry', array['Chemistry']::text[]),
    ('Khorana', 'Har Gobind Khorana', 'Biology', array['Biology', 'Science']::text[]),
    ('Watson', 'James Watson', 'Biology', array['Biology']::text[]),
    ('Crick', 'Francis Crick', 'Biology', array['Biology']::text[]),
    ('Nash', 'John Nash', 'Mathematics', array['Mathematics']::text[]),
    ('Ramanujan', 'Srinivasa Ramanujan', 'Mathematics', array['Mathematics']::text[]),
    ('Sen', 'Amartya Sen', 'Economics', array['Economics']::text[]),
    ('Tagore', 'Rabindranath Tagore', 'Literature', array['English']::text[]),
    ('Darwin', 'Charles Darwin', 'Natural Science', array['Biology', 'Science']::text[]),
    ('Faraday', 'Michael Faraday', 'Physics', array['Physics', 'Science']::text[]),
    ('Tesla', 'Nikola Tesla', 'Physics', array['Physics']::text[])
) as seed(name, full_name, field, subjects)
where not exists (
  select 1
  from public.batch_heroes existing
  where lower(existing.name) = lower(seed.name)
);

alter table public.batch_heroes enable row level security;
alter table public.batch_heroes force row level security;

drop policy if exists "batch_heroes_select_team" on public.batch_heroes;
create policy "batch_heroes_select_team"
  on public.batch_heroes
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and replace(role::text, '_', '-') not in ('parent', 'tutor', 'student')
    )
  );

drop policy if exists "batch_heroes_insert_superadmin" on public.batch_heroes;
create policy "batch_heroes_insert_superadmin"
  on public.batch_heroes
  for insert
  to authenticated
  with check (private.is_superadmin());

drop policy if exists "batch_heroes_update_superadmin" on public.batch_heroes;
create policy "batch_heroes_update_superadmin"
  on public.batch_heroes
  for update
  to authenticated
  using (private.is_superadmin())
  with check (private.is_superadmin());

drop policy if exists "batch_heroes_delete_superadmin" on public.batch_heroes;
create policy "batch_heroes_delete_superadmin"
  on public.batch_heroes
  for delete
  to authenticated
  using (private.is_superadmin());

grant select, insert, update, delete on table public.batch_heroes to authenticated;
grant usage, select on sequence public.batch_heroes_id_seq to authenticated;

notify pgrst, 'reload schema';
