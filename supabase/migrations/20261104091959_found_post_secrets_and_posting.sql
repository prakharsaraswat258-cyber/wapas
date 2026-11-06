-- Phase 04: finders post found items (rules PO1-PO5, permissions table in
-- docs/blueprint/06-rules.md).
--
-- * found_posts.hidden_question + found_post_secrets (the answer). Only the
--   post's finder can ever read the answer.
-- * Insert / update / delete policies for finders, with column grants so a
--   finder can't set short_id, closes_at, seeded_by_founder, is_sample, etc.
-- * Every write policy also checks the writer is an active member (not banned,
--   profile finished). The proxy signs banned users out, but their token keeps
--   working against the API for up to an hour, so the database checks too.
-- * Storage: owner-folder uploads to found-photos, and a private bucket for
--   ID-card photos.
-- * public.create_found_post: the post and its answer in one transaction.

-- ---------------------------------------------------------------------------
-- Who may write
-- ---------------------------------------------------------------------------

-- Signed in and not banned.
create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active'
  );
$$;

-- Active, and finished the first-sign-in step (first name + age tick, rule S2).
create function private.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'active'
      and p.first_name is not null
      and p.age_ok_at is not null
  );
$$;

revoke all on function private.is_active_user() from public;
revoke all on function private.is_active_member() from public;
grant execute on function private.is_active_user() to authenticated, service_role;
grant execute on function private.is_active_member() to authenticated, service_role;

-- Profiles: a banned user can't rename themselves either.
drop policy "Users update their own profile" on public.profiles;
create policy "Users update their own profile"
on public.profiles for update
to authenticated
using ((select auth.uid()) = id and (select private.is_active_user()))
with check ((select auth.uid()) = id and (select private.is_active_user()));

-- ---------------------------------------------------------------------------
-- found_posts: hidden question, defaults, write grants and policies
-- ---------------------------------------------------------------------------

alter table public.found_posts
  add column hidden_question text null
    check (
      hidden_question is null
      or (hidden_question = btrim(hidden_question) and char_length(hidden_question) between 1 and 120)
    ),
  -- Posting sets it to the moment of posting (the finder doesn't type it).
  alter column found_at set default now();

comment on column public.found_posts.hidden_question is
  'Asked of claimants (rule PO1). Not in public_found_posts; the answer lives in found_post_secrets.';

-- Columns a finder may write. short_id, closes_at, created_at, found_at,
-- last_nudged_at, seeded_by_founder and is_sample are server-only.
grant insert (
  id, finder_id, category_id, block_id, room_spot, photo_path, thumb_path,
  photo_is_private, id_initial, status, desk_id, seconds_to_post, hidden_question
) on table public.found_posts to authenticated;
grant update (room_spot, status, desk_id, hidden_question) on table public.found_posts to authenticated;
grant delete on table public.found_posts to authenticated;

-- Insert: your own post, open status, photo in your own folder named after
-- the post id, and a hidden question when you're keeping the item (PO1).
create policy "Finders post found items"
on public.found_posts for insert
to authenticated
with check (
  finder_id = (select auth.uid())
  and not seeded_by_founder
  and not is_sample
  and status in ('with_finder', 'at_desk', 'left_in_place')
  and photo_path = (select auth.uid())::text || '/' || id::text || '.jpg'
  and thumb_path = (select auth.uid())::text || '/' || id::text || '-thumb.jpg'
  and (status <> 'with_finder' or hidden_question is not null or id_initial is not null)
  and (select private.is_active_member())
);

-- Update: only open posts, and only to an open status or closed (unclaimed_closed).
create policy "Finders update their own open posts"
on public.found_posts for update
to authenticated
using (
  finder_id = (select auth.uid())
  and status in ('with_finder', 'at_desk', 'left_in_place')
  and (select private.is_active_member())
)
with check (
  finder_id = (select auth.uid())
  and status in ('with_finder', 'at_desk', 'left_in_place', 'unclaimed_closed')
  and (status <> 'with_finder' or hidden_question is not null or id_initial is not null)
  and (select private.is_active_member())
);

-- Delete (F31): the finder's own posts.
create policy "Finders delete their own posts"
on public.found_posts for delete
to authenticated
using (finder_id = (select auth.uid()) and (select private.is_active_member()));

-- The before-write trigger now also keeps closes_at in step with status changes
-- (rule E2: left where found closes within 3 days of being left; otherwise 60 days after posting).
create or replace function private.found_posts_before_write()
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
  elsif new.status is distinct from old.status and new.closes_at is not distinct from old.closes_at then
    if new.status = 'left_in_place' then
      new.closes_at := least(old.closes_at, now() + interval '3 days');
    elsif old.status = 'left_in_place' and new.status in ('with_finder', 'at_desk') then
      new.closes_at := greatest(old.closes_at, new.created_at + interval '60 days');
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

-- ---------------------------------------------------------------------------
-- found_post_secrets: the answer to the hidden question. Finder-only, ever.
-- ---------------------------------------------------------------------------
create table public.found_post_secrets (
  found_post_id uuid primary key references public.found_posts (id) on delete cascade,
  answer text not null check (answer = btrim(answer) and char_length(answer) between 1 and 80)
);

comment on table public.found_post_secrets is
  'Hidden answers. Only the finder of the post can read them; claimants never can.';

alter table public.found_post_secrets enable row level security;
revoke all on table public.found_post_secrets from anon, authenticated;
grant select, insert on table public.found_post_secrets to authenticated;
grant all on table public.found_post_secrets to service_role;

create policy "Finders read their own answers"
on public.found_post_secrets for select
to authenticated
using (
  exists (
    select 1 from public.found_posts fp
    where fp.id = found_post_id and fp.finder_id = (select auth.uid())
  )
);

create policy "Finders add the answer to their own post"
on public.found_post_secrets for insert
to authenticated
with check (
  exists (
    select 1 from public.found_posts fp
    where fp.id = found_post_id
      and fp.finder_id = (select auth.uid())
      and fp.hidden_question is not null
  )
  and (select private.is_active_member())
);

-- A hidden question never exists without its answer: checked at commit, so the
-- post and the answer can be inserted one after the other in one transaction.
create function private.found_post_needs_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.hidden_question is null then
    return null;
  end if;
  -- Deleted later in the same transaction: nothing to check.
  if not exists (select 1 from public.found_posts fp where fp.id = new.id) then
    return null;
  end if;
  if not exists (select 1 from public.found_post_secrets s where s.found_post_id = new.id) then
    raise exception 'A hidden question needs its answer'
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

revoke all on function private.found_post_needs_secret() from public;

create constraint trigger found_posts_needs_secret
after insert or update of hidden_question on public.found_posts
deferrable initially deferred
for each row execute function private.found_post_needs_secret();

-- ---------------------------------------------------------------------------
-- Storage. Photos are made on the phone (1600 px + 480 px JPEG, no EXIF) and
-- uploaded to {user id}/{post id}.jpg and {user id}/{post id}-thumb.jpg.
-- found-photos: public read (bucket URLs). found-photos-private: ID cards,
-- no public read; the finder reads their own (approved claimants: phase 05).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('found-photos-private', 'found-photos-private', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy "Members upload found photos to their own folder"
on storage.objects for insert
to authenticated
with check (
  bucket_id in ('found-photos', 'found-photos-private')
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.jpg$'
  and (select private.is_active_member())
);

create policy "Finders read their own found photos"
on storage.objects for select
to authenticated
using (
  bucket_id in ('found-photos', 'found-photos-private')
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Finders delete their own found photos"
on storage.objects for delete
to authenticated
using (
  bucket_id in ('found-photos', 'found-photos-private')
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.is_active_user())
);

-- ---------------------------------------------------------------------------
-- create_found_post: post + answer in one transaction. Security invoker, so
-- every policy above still applies; the checks here give clear messages.
-- Messages raised with check_violation are shown to the finder as they are.
-- ---------------------------------------------------------------------------
create function public.create_found_post(
  p_id uuid,
  p_category_id uuid,
  p_block_id uuid,
  p_room_spot text,
  p_status text,
  p_desk_id uuid,
  p_hidden_question text,
  p_answer text,
  p_id_initial text,
  p_seconds_to_post integer
)
returns table (post_id uuid, post_short_id text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_category_slug text;
  v_is_id_card boolean;
  v_bucket text;
  v_question text := nullif(btrim(coalesce(p_hidden_question, '')), '');
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
  v_spot text := nullif(btrim(coalesce(p_room_spot, '')), '');
  v_initial text := upper(nullif(btrim(coalesce(p_id_initial, '')), ''));
  v_desk uuid := null;
  v_short_id text;
begin
  if v_uid is null then
    raise exception 'Sign in to post.' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'Missing post id.' using errcode = 'check_violation';
  end if;

  select c.slug into v_category_slug from public.categories c where c.id = p_category_id;
  if v_category_slug is null then
    raise exception 'Pick what it is.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.blocks b where b.id = p_block_id) then
    raise exception 'Pick the block where you found it.' using errcode = 'check_violation';
  end if;
  if p_status is null or p_status not in ('with_finder', 'at_desk', 'left_in_place') then
    raise exception 'Say what you did with it.' using errcode = 'check_violation';
  end if;
  if p_status = 'at_desk' then
    select d.id into v_desk from public.desks d
    where d.id = p_desk_id and d.active and d.permission_noted_on is not null;
    if v_desk is null then
      raise exception 'Pick the desk you left it at.' using errcode = 'check_violation';
    end if;
  end if;
  if p_seconds_to_post is null or p_seconds_to_post < 0 then
    raise exception 'Missing posting time.' using errcode = 'check_violation';
  end if;
  if v_spot is not null and char_length(v_spot) > 80 then
    raise exception 'Keep the room or spot under 80 characters.' using errcode = 'check_violation';
  end if;

  v_is_id_card := v_category_slug = 'id-card';
  if v_is_id_card then
    -- Rule PO2: the first letter of the name instead of a hidden question.
    if v_initial is null or v_initial !~ '^[A-Z]$' then
      raise exception 'Add the first letter of the name on the card.' using errcode = 'check_violation';
    end if;
    v_question := null;
    v_answer := null;
  else
    v_initial := null;
    if (v_question is null) <> (v_answer is null) then
      raise exception 'Add both the question and its answer.' using errcode = 'check_violation';
    end if;
    -- Rule PO1: required unless the desk or the spot does the check.
    if p_status = 'with_finder' and v_question is null then
      raise exception 'Ask the owner something only they''d know.' using errcode = 'check_violation';
    end if;
    if char_length(v_question) > 120 then
      raise exception 'Keep the question under 120 characters.' using errcode = 'check_violation';
    end if;
    if char_length(v_answer) > 80 then
      raise exception 'Keep the answer under 80 characters.' using errcode = 'check_violation';
    end if;
  end if;

  -- Rule PO1: a photo, already uploaded by this finder.
  v_bucket := case when v_is_id_card then 'found-photos-private' else 'found-photos' end;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = v_bucket and o.name = v_uid::text || '/' || p_id::text || '.jpg'
  ) or not exists (
    select 1 from storage.objects o
    where o.bucket_id = v_bucket and o.name = v_uid::text || '/' || p_id::text || '-thumb.jpg'
  ) then
    raise exception 'Add a photo first.' using errcode = 'check_violation';
  end if;

  insert into public.found_posts (
    id, finder_id, category_id, block_id, room_spot, photo_path, thumb_path,
    photo_is_private, id_initial, status, desk_id, seconds_to_post, hidden_question
  ) values (
    p_id, v_uid, p_category_id, p_block_id, v_spot,
    v_uid::text || '/' || p_id::text || '.jpg',
    v_uid::text || '/' || p_id::text || '-thumb.jpg',
    v_is_id_card, v_initial, p_status, v_desk, p_seconds_to_post, v_question
  )
  returning short_id into v_short_id;

  if v_answer is not null then
    insert into public.found_post_secrets (found_post_id, answer) values (p_id, v_answer);
  end if;

  return query select p_id, v_short_id;
end;
$$;

revoke all on function public.create_found_post(uuid, uuid, uuid, text, text, uuid, text, text, text, integer) from public, anon;
grant execute on function public.create_found_post(uuid, uuid, uuid, text, text, uuid, text, text, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- update_found_post: the finder edits room/spot and status (with_finder /
-- at_desk / left_in_place). Moving to "I have it" without a hidden question
-- needs one now, added with its answer in the same transaction.
-- ---------------------------------------------------------------------------
create function public.update_found_post(
  p_id uuid,
  p_room_spot text,
  p_status text,
  p_desk_id uuid,
  p_hidden_question text,
  p_answer text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_post record;
  v_spot text := nullif(btrim(coalesce(p_room_spot, '')), '');
  v_question text := nullif(btrim(coalesce(p_hidden_question, '')), '');
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
  v_desk uuid := null;
begin
  if v_uid is null then
    raise exception 'Sign in to edit.' using errcode = 'insufficient_privilege';
  end if;

  select fp.status, fp.hidden_question, c.slug as category_slug into v_post
  from public.found_posts fp
  join public.categories c on c.id = fp.category_id
  where fp.id = p_id and fp.finder_id = v_uid;
  if not found then
    raise exception 'Post not found.' using errcode = 'no_data_found';
  end if;
  if v_post.status not in ('with_finder', 'at_desk', 'left_in_place') then
    raise exception 'This post is closed.' using errcode = 'check_violation';
  end if;
  if p_status is null or p_status not in ('with_finder', 'at_desk', 'left_in_place') then
    raise exception 'Say where it is now.' using errcode = 'check_violation';
  end if;
  if p_status = 'at_desk' then
    select d.id into v_desk from public.desks d
    where d.id = p_desk_id and d.active and d.permission_noted_on is not null;
    if v_desk is null then
      raise exception 'Pick the desk you left it at.' using errcode = 'check_violation';
    end if;
  end if;
  if v_spot is not null and char_length(v_spot) > 80 then
    raise exception 'Keep the room or spot under 80 characters.' using errcode = 'check_violation';
  end if;

  if p_status = 'with_finder' and v_post.category_slug <> 'id-card' and v_post.hidden_question is null then
    if v_question is null or v_answer is null then
      raise exception 'Ask the owner something only they''d know.' using errcode = 'check_violation';
    end if;
    if char_length(v_question) > 120 or char_length(v_answer) > 80 then
      raise exception 'Keep the question under 120 and the answer under 80 characters.' using errcode = 'check_violation';
    end if;
    update public.found_posts
    set room_spot = v_spot, status = p_status, desk_id = null, hidden_question = v_question
    where id = p_id;
    insert into public.found_post_secrets (found_post_id, answer) values (p_id, v_answer);
    return;
  end if;

  update public.found_posts
  set room_spot = v_spot, status = p_status, desk_id = v_desk
  where id = p_id;
end;
$$;

revoke all on function public.update_found_post(uuid, text, text, uuid, text, text) from public, anon;
grant execute on function public.update_found_post(uuid, text, text, uuid, text, text) to authenticated;
