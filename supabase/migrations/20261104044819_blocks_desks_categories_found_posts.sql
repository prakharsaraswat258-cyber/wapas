-- Phase 02: blocks, desks, categories, profiles and found posts (docs/blueprint/07-data.md).
-- Every table has RLS on and explicit grants (new tables are not auto-exposed).
-- Anon never selects found_posts directly: public reads go through the
-- public_found_posts view, which only returns public columns.

-- Private schema: not exposed through the Data API. Holds helper functions.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
-- New functions here are not callable by everyone unless granted.
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- profiles (sign-in arrives in phase 03; created now so found_posts.finder_id has a target)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text null check (first_name is null or char_length(first_name) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select, update (first_name) on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

create policy "Users read their own profile"
on public.profiles for select
to authenticated
using ((select auth.uid()) = id);

create policy "Users update their own profile"
on public.profiles for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------
create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  area text not null check (area in ('academic', 'hostel', 'mess', 'sports', 'library', 'other')),
  neighbour_slugs text[] not null default '{}',
  active boolean not null default true,
  sort_order integer not null default 0,
  is_sample boolean not null default false
);

create index blocks_sort_order_idx on public.blocks (sort_order);

alter table public.blocks enable row level security;
revoke all on table public.blocks from anon, authenticated;
grant select on table public.blocks to anon, authenticated;
grant all on table public.blocks to service_role;

create policy "Anyone reads active blocks"
on public.blocks for select
to anon, authenticated
using (active);

-- ---------------------------------------------------------------------------
-- desks
-- ---------------------------------------------------------------------------
create table public.desks (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.blocks (id) on delete cascade,
  name text not null,
  where_in_block text not null,
  hours text not null,
  kind text not null check (kind in ('security', 'block_counter', 'warden')),
  last_checked_on date null,
  permission_noted_on date null,
  active boolean not null default true,
  is_sample boolean not null default false
);

create index desks_block_id_idx on public.desks (block_id);

alter table public.desks enable row level security;
revoke all on table public.desks from anon, authenticated;
grant select on table public.desks to anon, authenticated;
grant all on table public.desks to service_role;

-- A desk is listed only once it is active and its permission has been noted.
create policy "Anyone reads listed desks"
on public.desks for select
to anon, authenticated
using (active and permission_noted_on is not null);

-- ---------------------------------------------------------------------------
-- categories (fixed list, seeded below)
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  icon text not null,
  is_valuable boolean not null default false,
  question_suggestions text[] not null default '{}',
  sort_order integer not null default 0
);

alter table public.categories enable row level security;
revoke all on table public.categories from anon, authenticated;
grant select on table public.categories to anon, authenticated;
grant all on table public.categories to service_role;

create policy "Anyone reads categories"
on public.categories for select
to anon, authenticated
using (true);

insert into public.categories (slug, name, icon, is_valuable, question_suggestions, sort_order) values
  ('water-bottle', 'Water bottle', 'glass-water', false,
    array['What sticker is on it?', 'What colour is the lid?'], 1),
  ('earphones', 'Earphones', 'headphones', false,
    array['What brand and colour is the case?', 'Anything stuck on the case?'], 2),
  ('umbrella-clothing', 'Umbrella or clothing', 'umbrella', false,
    array['What colour is it?', 'Is there a name tag or print?'], 3),
  ('phone', 'Phone', 'smartphone', true,
    array['What''s the lock-screen picture?', 'What colour is the cover?'], 4),
  ('id-card', 'ID card', 'id-card', true,
    array[]::text[], 5),
  ('wallet-keys', 'Wallet or keys', 'wallet', true,
    array['What keyring is on it?', 'What colour is the wallet?'], 6),
  ('bag', 'Bag', 'backpack', false,
    array['What''s inside the front pocket?', 'What colour and brand?'], 7),
  ('laptop-charger', 'Laptop or charger', 'laptop', true,
    array['What brand, and any stickers?', 'What''s the wallpaper?'], 8),
  ('other', 'Something else', 'package', false,
    array['Describe one detail only the owner would know'], 9);

-- ---------------------------------------------------------------------------
-- found_posts
-- ---------------------------------------------------------------------------

-- 8 characters from a lowercase alphabet without look-alikes (no i, l, o, 0, 1).
create function private.new_short_id()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  random_bytes bytea := uuid_send(gen_random_uuid());
  result text := '';
begin
  for i in 0..7 loop
    result := result || substr(alphabet, (get_byte(random_bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return result;
end;
$$;

revoke all on function private.new_short_id() from public;
-- Harmless (returns a random string); needed because column defaults run as the inserting role.
grant execute on function private.new_short_id() to authenticated, service_role;

create table public.found_posts (
  id uuid primary key default gen_random_uuid(),
  short_id text not null unique default private.new_short_id(),
  finder_id uuid null references public.profiles (id) on delete set null,
  category_id uuid not null references public.categories (id),
  block_id uuid not null references public.blocks (id),
  room_spot text null check (room_spot is null or char_length(room_spot) <= 80),
  found_at timestamptz not null,
  photo_path text null,
  thumb_path text null,
  photo_is_private boolean not null default false,
  id_initial character(1) null check (id_initial is null or id_initial ~ '^[A-Z]$'),
  status text not null default 'with_finder' check (status in (
    'with_finder', 'at_desk', 'left_in_place', 'claimed', 'returned',
    'returned_unconfirmed', 'unclaimed_closed', 'hidden'
  )),
  desk_id uuid null references public.desks (id),
  seconds_to_post integer null check (seconds_to_post is null or seconds_to_post >= 0),
  seeded_by_founder boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  last_nudged_at timestamptz null,
  -- Set by the trigger below when not given (lib/rules/time.ts has the same rule).
  closes_at timestamptz not null,
  constraint found_posts_at_desk_needs_desk check (status <> 'at_desk' or desk_id is not null)
);

create index found_posts_status_created_at_idx on public.found_posts (status, created_at desc);
create index found_posts_block_id_created_at_idx on public.found_posts (block_id, created_at desc);
create index found_posts_category_id_idx on public.found_posts (category_id);
create index found_posts_finder_id_idx on public.found_posts (finder_id);
create index found_posts_desk_id_idx on public.found_posts (desk_id);

-- Before insert/update: retry the short id on a clash, default closes_at, and
-- enforce the ID-card rule (PO2), which needs the category slug.
-- Security definer so the clash check sees every row, not only the caller's own.
create function private.found_posts_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  category_slug text;
begin
  if tg_op = 'INSERT' then
    while new.short_id is null
      or exists (select 1 from public.found_posts fp where fp.short_id = new.short_id) loop
      new.short_id := private.new_short_id();
    end loop;

    if new.closes_at is null then
      -- Open window: 60 days, or 3 days when left where found.
      new.closes_at := new.created_at
        + case when new.status = 'left_in_place' then interval '3 days' else interval '60 days' end;
    end if;
  end if;

  select c.slug into category_slug from public.categories c where c.id = new.category_id;
  if category_slug = 'id-card' and (not new.photo_is_private or new.id_initial is null) then
    raise exception 'ID-card posts need a private photo and a name initial'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function private.found_posts_before_write() from public;

create trigger found_posts_before_write
before insert or update on public.found_posts
for each row execute function private.found_posts_before_write();

alter table public.found_posts enable row level security;
-- No table-wide select for anon. Signed-in users see only their own posts here;
-- everything public goes through public_found_posts.
revoke all on table public.found_posts from anon, authenticated;
grant select on table public.found_posts to authenticated;
grant all on table public.found_posts to service_role;

create policy "Finders read their own posts"
on public.found_posts for select
to authenticated
using ((select auth.uid()) = finder_id);

-- ---------------------------------------------------------------------------
-- public_found_posts: the only public read path for found posts.
-- A security definer function in the unexposed private schema returns public
-- columns only (photo paths are null when the photo is private) and never
-- hidden posts. The view in public is security_invoker, as the Supabase docs ask.
-- ---------------------------------------------------------------------------
create function private.public_found_posts()
returns table (
  short_id text,
  category_id uuid,
  block_id uuid,
  room_spot text,
  found_at timestamptz,
  created_at timestamptz,
  status text,
  desk_id uuid,
  id_initial character(1),
  closes_at timestamptz,
  photo_path text,
  thumb_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    fp.short_id,
    fp.category_id,
    fp.block_id,
    fp.room_spot,
    fp.found_at,
    fp.created_at,
    fp.status,
    fp.desk_id,
    fp.id_initial,
    fp.closes_at,
    case when fp.photo_is_private then null else fp.photo_path end,
    case when fp.photo_is_private then null else fp.thumb_path end
  from public.found_posts fp
  where fp.status <> 'hidden';
$$;

revoke all on function private.public_found_posts() from public;
grant execute on function private.public_found_posts() to anon, authenticated, service_role;

create view public.public_found_posts
with (security_invoker = true)
as select * from private.public_found_posts();

revoke all on table public.public_found_posts from anon, authenticated;
grant select on table public.public_found_posts to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Storage: public bucket for found-item photos (full 1600 px + 480 px thumbnail,
-- both made on the phone). Read is public through the bucket's public URLs;
-- no storage.objects policies yet, so nobody can upload, list or delete
-- (phase 04 adds the upload policy).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('found-photos', 'found-photos', true, 2097152, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;
