-- Phase 03: sign-in. Profile fields, a profiles row for every new auth user,
-- and column grants so a user can't change their own status or points.
--
-- first_name stays nullable in the database: an email-code user has no name
-- until the first-sign-in step. The app treats a profile as finished only when
-- first_name and age_ok_at are both set, and every action that needs an
-- account asks for them first.

alter table public.profiles
  drop constraint profiles_first_name_check,
  add constraint profiles_first_name_check
    check (first_name is null or char_length(first_name) between 1 and 30),
  add column age_ok_at timestamptz null,
  add column status text not null default 'active' check (status in ('active', 'banned')),
  add column push_on boolean not null default false,
  add column email_on boolean not null default true,
  add column on_returners_list boolean not null default false,
  add column points integer not null default 0;

comment on column public.profiles.first_name is
  'Shown to other users instead of the email (rule P1). Null until the first-sign-in step.';
comment on column public.profiles.age_ok_at is
  'When the user ticked "18 or older, or my parent/guardian is okay" (rule S2). Set by server code.';
comment on column public.profiles.status is
  'active or banned. Checked server-side on every request; never read from user_metadata.';

-- Users may change only these columns of their own row. status, points and
-- age_ok_at are written by server code (secret key) only.
revoke update on table public.profiles from authenticated;
grant update (first_name, push_on, email_on, on_returners_list) on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- A profiles row for every new auth user. Google sends given_name / full_name
-- in the user metadata; email-code users have neither, so first_name is null.
-- The metadata is user-editable, so it only pre-fills the name: nothing that
-- grants access comes from it.
-- ---------------------------------------------------------------------------
create function private.first_name_from_metadata(meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(left(btrim(coalesce(
      nullif(btrim(meta ->> 'given_name'), ''),
      split_part(btrim(coalesce(meta ->> 'full_name', meta ->> 'name', '')), ' ', 1)
    )), 30)),
    ''
  )
$$;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, first_name)
  values (new.id, private.first_name_from_metadata(new.raw_user_meta_data))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Users created before this migration (none expected outside tests).
insert into public.profiles (id, first_name)
select u.id, private.first_name_from_metadata(u.raw_user_meta_data)
from auth.users u
on conflict (id) do nothing;
