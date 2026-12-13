-- The found form gets more freedom:
-- * any block from 1 to 60, a hostel, or "Somewhere else" with the place typed;
-- * a short name for the item, typed by the finder ("Steel water bottle").
-- The category stays: alerts, ID-card rules and filters still use it.

-- ---------------------------------------------------------------------------
-- Places. Blocks 32 to 36, Library and Hostel BH-1 come from the sample seed,
-- so they're left alone here.
-- ---------------------------------------------------------------------------
insert into public.blocks (name, slug, area, sort_order)
select 'Block ' || n, 'block-' || n, 'academic', n
from generate_series(1, 60) as n
where n not between 32 and 36
on conflict (slug) do nothing;

insert into public.blocks (name, slug, area, sort_order) values
  ('Hostel', 'hostel', 'hostel', 62),
  ('Somewhere else', 'somewhere-else', 'other', 100)
on conflict (slug) do nothing;

-- Number order everywhere: Block 1 to 60, then Library and the hostels.
update public.blocks set sort_order = substring(slug from 7)::integer where slug ~ '^block-[0-9]+$';
update public.blocks set sort_order = 61 where slug = 'library';
update public.blocks set sort_order = 63 where slug = 'bh-1';

-- ---------------------------------------------------------------------------
-- What it is, in the finder's words. Public, so the form asks for a short
-- name and keeps telling details for the hidden question.
-- ---------------------------------------------------------------------------
alter table public.found_posts
  add column item_name text check (item_name is null or char_length(item_name) between 1 and 40);

comment on column public.found_posts.item_name is
  'Short public name typed by the finder. Null on ID cards and on older posts (they show the category name).';

grant insert (item_name) on table public.found_posts to authenticated;

-- ---------------------------------------------------------------------------
-- create_found_post: takes the item name, and needs a typed place for
-- "Somewhere else". The old version is dropped so there's one signature.
-- ---------------------------------------------------------------------------
drop function public.create_found_post(uuid, uuid, uuid, text, text, uuid, text, text, text, integer);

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
  p_seconds_to_post integer,
  p_item_name text default null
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
  v_item text := nullif(btrim(regexp_replace(coalesce(p_item_name, ''), '\s+', ' ', 'g')), '');
  v_block_slug text;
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
  select b.slug into v_block_slug from public.blocks b where b.id = p_block_id;
  if v_block_slug is null then
    raise exception 'Pick where you found it.' using errcode = 'check_violation';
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
  -- "Somewhere else": the finder types the place.
  if v_block_slug = 'somewhere-else' and v_spot is null then
    raise exception 'Type where you found it.' using errcode = 'check_violation';
  end if;
  if v_item is not null and char_length(v_item) > 40 then
    raise exception 'Keep what it is under 40 characters.' using errcode = 'check_violation';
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
    photo_is_private, id_initial, status, desk_id, seconds_to_post, hidden_question, item_name
  ) values (
    p_id, v_uid, p_category_id, p_block_id, v_spot,
    v_uid::text || '/' || p_id::text || '.jpg',
    v_uid::text || '/' || p_id::text || '-thumb.jpg',
    v_is_id_card, v_initial, p_status, v_desk, p_seconds_to_post, v_question,
    case when v_is_id_card then null else v_item end
  )
  returning short_id into v_short_id;

  if v_answer is not null then
    insert into public.found_post_secrets (found_post_id, answer) values (p_id, v_answer);
  end if;

  return query select p_id, v_short_id;
end;
$$;

revoke all on function public.create_found_post(uuid, uuid, uuid, text, text, uuid, text, text, text, integer, text) from public, anon;
grant execute on function public.create_found_post(uuid, uuid, uuid, text, text, uuid, text, text, text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- public_found_posts gains item_name.
-- ---------------------------------------------------------------------------
drop view public.public_found_posts;
drop function private.public_found_posts();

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
  thumb_path text,
  feed_until timestamptz,
  finder_unresponsive boolean,
  item_name text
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
    case when fp.photo_is_private then null else fp.thumb_path end,
    fp.feed_until,
    fp.finder_unresponsive,
    fp.item_name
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
