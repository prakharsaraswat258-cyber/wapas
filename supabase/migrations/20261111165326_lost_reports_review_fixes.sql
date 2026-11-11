-- Phase 09 review fixes.
-- 1. A report's days span at most 15 (lost_to - lost_from <= 14). An edit could
--    pass the "14 days back from the day it was made" check and still break the
--    table constraint, showing a raw database error. Checked here with words.
-- 2. A claim links the claimant's newest earlier report whose text was also
--    written before the post, so an edited newer report doesn't hide an older
--    report that still counts as "written before".
-- 3. Reports past expires_at (until phase 10 marks them expired) no longer show
--    matches in Me.
-- 4. The finder's hint says "this week", so it counts only reports whose last
--    lost day is in the last 7 days (alerts still go to every matching report).

create or replace function private.check_lost_input(
  p_category_id uuid,
  p_block_ids uuid[],
  p_lost_from date,
  p_lost_to date,
  p_anchor_day date
)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_blocks uuid[];
  v_today date := private.kolkata_day(now());
begin
  if p_category_id is null or not exists (select 1 from public.categories c where c.id = p_category_id) then
    raise exception 'Pick what you lost.' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct b), '{}') into v_blocks from unnest(p_block_ids) as b where b is not null;
  if cardinality(v_blocks) = 0 then
    raise exception 'Pick where you lost it.' using errcode = 'check_violation';
  end if;
  if cardinality(v_blocks) > 3 then
    raise exception 'Pick up to 3 blocks.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.blocks b where b.id = any (v_blocks) and b.active) <> cardinality(v_blocks) then
    raise exception 'Pick blocks from the list.' using errcode = 'check_violation';
  end if;

  if p_lost_from is null or p_lost_to is null then
    raise exception 'Say roughly when you lost it.' using errcode = 'check_violation';
  end if;
  if p_lost_from > p_lost_to then
    raise exception 'The first day should come before the last.' using errcode = 'check_violation';
  end if;
  if p_lost_to > v_today then
    raise exception 'Pick days that have already happened.' using errcode = 'check_violation';
  end if;
  if p_lost_from < p_anchor_day - 14 then
    raise exception 'Pick days in the last 14 days.' using errcode = 'check_violation';
  end if;
  if p_lost_to - p_lost_from > 14 then
    raise exception 'Pick 15 days or fewer.' using errcode = 'check_violation';
  end if;

  return v_blocks;
end;
$$;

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
    join public.lost_reports lr on lr.owner_id = new.claimant_id and lr.category_id = fp.category_id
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

create or replace function private.get_my_lost_matches()
returns table (
  lost_report_id uuid,
  short_id text, category_id uuid, block_id uuid, room_spot text, found_at timestamptz, created_at timestamptz,
  status text, desk_id uuid, id_initial character(1), closes_at timestamptz, photo_path text, thumb_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    lr.id,
    fp.short_id, fp.category_id, fp.block_id, fp.room_spot, fp.found_at, fp.created_at,
    fp.status, fp.desk_id, fp.id_initial, fp.closes_at,
    case when fp.photo_is_private then null else fp.photo_path end,
    case when fp.photo_is_private then null else fp.thumb_path end
  from public.lost_reports lr
  cross join lateral private.find_matches_for_report(lr.id) as m
  join public.found_posts fp on fp.id = m
  where lr.owner_id = (select auth.uid())
    and lr.status = 'open'
    and lr.expires_at > now()
    and not exists (
      select 1 from public.matches x
      where x.lost_report_id = lr.id and x.found_post_id = fp.id and x.dismissed_by_owner
    )
  order by fp.created_at desc
  limit 100;
$$;

create or replace function private.count_lost_near(p_category_id uuid, p_block_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct lr.owner_id)::integer
  from public.lost_reports lr
  join public.profiles p on p.id = lr.owner_id and p.status = 'active'
  where lr.category_id = p_category_id
    and lr.status = 'open'
    and lr.expires_at > now()
    and lr.owner_id is distinct from (select auth.uid())
    and private.lost_window_fits(now(), lr.lost_from, lr.lost_to)
    -- "this week": lost on one of the last 7 days.
    and lr.lost_to >= private.kolkata_day(now()) - 6
    and exists (
      select 1 from public.lost_report_blocks lrb
      where lrb.lost_report_id = lr.id
        and lrb.block_id in (select private.near_block_ids(p_block_id))
    );
$$;
