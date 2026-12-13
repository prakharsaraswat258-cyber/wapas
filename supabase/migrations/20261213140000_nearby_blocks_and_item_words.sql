-- Smarter matching between found posts and lost reports (rule L3):
-- * Blocks 1 to 60 get neighbours: block N starts out next to blocks N-2 to
--   N+2, added to any hand-kept list. The team can correct them from the real
--   campus map. The general "Hostel" sits next to every hostel.
-- * The same item: the same category, or the finder's words ("Boat earbuds")
--   and the owner's private description share a telling word. A post filed
--   under "Something else" then still reaches the right owner.
-- * The alert names the place typed for "Somewhere else" and the finder's
--   words for the item.
-- lib/lost/rules.ts and lib/found/words.ts hold the same rules for the app.

-- ---------------------------------------------------------------------------
-- Neighbours
-- ---------------------------------------------------------------------------
update public.blocks b
set neighbour_slugs = (
  select array_agg(distinct s order by s)
  from unnest(
    b.neighbour_slugs || array(
      select 'block-' || n
      from generate_series(
        substring(b.slug from 7)::integer - 2,
        substring(b.slug from 7)::integer + 2
      ) as n
      where n between 1 and 60 and n <> substring(b.slug from 7)::integer
    )
  ) as s
)
where b.slug ~ '^block-[0-9]+$';

update public.blocks b
set neighbour_slugs = (
  select coalesce(array_agg(distinct s order by s), '{}')
  from unnest(
    b.neighbour_slugs || array(select h.slug from public.blocks h where h.area = 'hostel' and h.slug <> 'hostel')
  ) as s
)
where b.slug = 'hostel';

-- ---------------------------------------------------------------------------
-- Words. Lower case, split on anything that isn't a letter or number, plural
-- "s" dropped, 3 letters or more, colours and filler left out.
-- ---------------------------------------------------------------------------
create function private.item_words(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct w), '{}')
  from (
    select case when length(t) > 3 and t like '%s' and t not like '%ss' then left(t, -1) else t end as w
    from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') as t
  ) x
  where length(w) >= 3
    and w <> all (array[
      'the', 'and', 'with', 'for', 'from', 'near', 'inside', 'has', 'have', 'was', 'had', 'one', 'two', 'some',
      'very', 'small', 'big', 'large', 'little', 'new', 'old', 'black', 'white', 'blue', 'red', 'green', 'yellow',
      'pink', 'grey', 'gray', 'brown', 'orange', 'purple', 'silver', 'gold', 'dark', 'light', 'colour', 'color',
      'colored', 'coloured', 'case', 'cover', 'lost', 'found', 'left', 'block', 'room', 'floor', 'his', 'her',
      'its', 'their', 'our', 'your', 'this', 'that', 'not', 'but', 'also', 'like', 'kind', 'type', 'brand',
      'thing', 'item'
    ]);
$$;

-- The same item: the same category, or the words overlap.
create function private.same_item(p_post_category uuid, p_item_name text, p_report_category uuid, p_description text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_post_category = p_report_category
    or (p_item_name is not null and p_description is not null
        and private.item_words(p_item_name) && private.item_words(p_description));
$$;

revoke all on function private.item_words(text) from public;
revoke all on function private.same_item(uuid, text, uuid, text) from public;

-- ---------------------------------------------------------------------------
-- Matching, both ways
-- ---------------------------------------------------------------------------
create or replace function private.find_matches_for_post(p_post_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select lr.id
  from public.found_posts fp
  join public.lost_reports lr on private.same_item(fp.category_id, fp.item_name, lr.category_id, lr.description)
  join public.profiles p on p.id = lr.owner_id and p.status = 'active'
  where fp.id = p_post_id
    and fp.status in ('with_finder', 'at_desk', 'left_in_place')
    and lr.status = 'open'
    and lr.expires_at > now()
    and lr.owner_id is distinct from fp.finder_id
    and private.lost_window_fits(fp.found_at, lr.lost_from, lr.lost_to)
    and exists (
      select 1 from public.lost_report_blocks lrb
      where lrb.lost_report_id = lr.id
        and lrb.block_id in (select private.near_block_ids(fp.block_id))
    );
$$;

create or replace function private.find_matches_for_report(p_report_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select fp.id
  from public.lost_reports lr
  join public.found_posts fp on private.same_item(fp.category_id, fp.item_name, lr.category_id, lr.description)
  where lr.id = p_report_id
    and fp.status in ('with_finder', 'at_desk', 'left_in_place')
    and fp.closes_at > now()
    and fp.finder_id is distinct from lr.owner_id
    and private.lost_window_fits(fp.found_at, lr.lost_from, lr.lost_to)
    and exists (
      select 1 from public.lost_report_blocks lrb
      where lrb.lost_report_id = lr.id
        and fp.block_id in (select private.near_block_ids(lrb.block_id))
    );
$$;

-- A claim's "written before" link uses the same rule.
create or replace function private.claims_link_lost_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.lost_report_id := (
    select lr.id
    from public.found_posts fp
    join public.lost_reports lr
      on lr.owner_id = new.claimant_id
      and private.same_item(fp.category_id, fp.item_name, lr.category_id, lr.description)
    where fp.id = new.found_post_id
      and lr.created_at < fp.created_at
      and private.lost_window_fits(fp.found_at, lr.lost_from, lr.lost_to)
      and exists (
        select 1 from public.lost_report_blocks lrb
        where lrb.lost_report_id = lr.id
          and lrb.block_id in (select private.near_block_ids(fp.block_id))
      )
    -- A report whose text predates the post first; then the newest.
    order by coalesce(lr.description_updated_at < fp.created_at, false) desc, lr.created_at desc
    limit 1
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The alert: "Found in Block 33: Boat earbuds. Is it yours?" With no words,
-- the category as before. "Somewhere else" shows the place the finder typed.
-- ---------------------------------------------------------------------------
create or replace function private.found_posts_match_lost_reports()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_place text;
begin
  if new.status not in ('with_finder', 'at_desk', 'left_in_place') then
    return null;
  end if;

  select case when b.slug = 'somewhere-else' then coalesce(new.room_spot, b.name) else b.name end
  into v_place
  from public.blocks b
  where b.id = new.block_id;

  if new.item_name is not null then
    v_title := left('Found in ' || v_place || ': ' || new.item_name || '. Is it yours?', 120);
  else
    select private.found_alert_title(c.slug, v_place) into v_title
    from public.categories c
    where c.id = new.category_id;
  end if;

  with inserted as (
    insert into public.matches (found_post_id, lost_report_id, notified_at)
    select new.id, m, now() from private.find_matches_for_post(new.id) as m
    on conflict (found_post_id, lost_report_id) do nothing
    returning lost_report_id
  ),
  owners as (
    select distinct lr.owner_id
    from inserted i join public.lost_reports lr on lr.id = i.lost_report_id
  )
  insert into public.notifications (user_id, type, title, body, link)
  select o.owner_id, 'lost_match', v_title,
    'It fits the lost report you saved. Have a look, and claim it if it''s yours.',
    '/item/' || new.short_id
  from owners o;

  return null;
end;
$$;
