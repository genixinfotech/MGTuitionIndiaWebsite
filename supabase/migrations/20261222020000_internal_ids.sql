-- Staff-entered internal IDs for students and tutors.
-- Uniqueness is separate for each table, and blank values stay unset.

alter table public.students
  add column if not exists internal_id text;

alter table public.tutors
  add column if not exists internal_id text;

create unique index if not exists students_internal_id_unique
  on public.students (lower(btrim(internal_id)))
  where internal_id is not null and btrim(internal_id) <> '';

create unique index if not exists tutors_internal_id_unique
  on public.tutors (lower(btrim(internal_id)))
  where internal_id is not null and btrim(internal_id) <> '';

notify pgrst, 'reload schema';
