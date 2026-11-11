-- Phase 09: private lost reports and two-way matching (rules L1-L7, D4;
-- permissions table in docs/blueprint/06-rules.md).
--
-- * lost_reports / lost_report_blocks: the owner reads their own. Nobody writes
--   them directly: save, edit and close run in security definer functions that
--   check auth.uid() and active status themselves (rules L1, L2).
-- * matches: one row per found post and lost report. The owner reads their own;
--   "Not mine" goes through dismiss_match.
-- * L3 lives in two SQL helpers (near_block_ids, lost_window_fits) used by every
--   match query, and in lib/rules/time.ts + lib/lost/rules.ts for the app.
-- * A new found post matches open lost reports in an after-insert trigger and
--   alerts each owner at once (L4). The app pushes those alerts after the
--   response (pushAfterResponse in the posting action).
-- * Public reads return basics only: "Looking for" is category, block and days,
--   grouped and counted (L6); the search and the finder's hint return found
--   posts' public columns and a number.
-- * A lost-report description is only ever returned to its owner, and to the
--   finder reviewing a claim linked to it, and then only when the report and its
--   description were written before the post (the "written before" tag).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The calendar day in Kolkata (India has one time zone and no daylight saving).
create function private.kolkata_day(p_at timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_at at time zone 'Asia/Kolkata')::date;
$$;

-- Rule L3, time part: found on a Kolkata day from lost_from to lost_to + 2 days.
-- Same rule as isWithinLostWindow in lib/rules/time.ts.
create function private.lost_window_fits(p_found_at timestamptz, p_lost_from date, p_lost_to date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.kolkata_day(p_found_at) between p_lost_from and p_lost_to + 2;
$$;

-- Rule L3, place part: the block itself and its neighbours. Neighbour lists are
-- kept by hand and may be one-sided, so a block listed by either side counts.
-- Same rule as nearBlockIds in lib/lost/rules.ts.
create function private.near_block_ids(p_block_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p_block_id
  union
  select nb.id from public.blocks b join public.blocks nb on nb.slug = any (b.neighbour_slugs) where b.id = p_block_id
  union
  select ob.id from public.blocks b join public.blocks ob on b.slug = any (ob.neighbour_slugs) where b.id = p_block_id;
$$;

revoke all on function private.kolkata_day(timestamptz) from public;
revoke all on function private.lost_window_fits(timestamptz, date, date) from public;
revoke all on function private.near_block_ids(uuid) from public;

-- ---------------------------------------------------------------------------
-- lost_reports (rule L1)
-- ---------------------------------------------------------------------------
create table public.lost_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid not null references public.categories (id),
  lost_from date not null,
  lost_to date not null,
  -- Private: the owner, and the finder of an item they claim (written before the post).
  description text null check (
    description is null or (
      char_length(description) between 1 and 300
      and description = btrim(description, E' \t\r\n')
      and description !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
    )
  ),
  -- When the description was last written. "Written before they saw your photo"
  -- needs the text itself to predate the post, not only the report.
  description_updated_at timestamptz null,
  status text not null default 'open' check (status in ('open', 'found', 'closed', 'expired')),
  created_at timestamptz not null default now(),
  -- Rule L7: 30 days (the expiry and day-25 reminder jobs are phase 10).
  expires_at timestamptz not null default now() + interval '30 days',
  reminded_at timestamptz null,
  closed_at timestamptz null,
  constraint lost_reports_window check (lost_from <= lost_to and lost_to - lost_from <= 14)
);

comment on table public.lost_reports is
  'Private lost reports (rules L1-L7). Owner reads their own; written only by the lost-report functions.';

create index lost_reports_owner_id_status_idx on public.lost_reports (owner_id, status);
-- The match queries: open reports by category.
create index lost_reports_open_category_idx on public.lost_reports (category_id, lost_to) where status = 'open';

alter table public.lost_reports enable row level security;
revoke all on table public.lost_reports from anon, authenticated;
grant select on table public.lost_reports to authenticated;
grant all on table public.lost_reports to service_role;

create policy "Owners read their own lost reports"
on public.lost_reports for select
to authenticated
using (owner_id = (select auth.uid()));

-- Keeps description_updated_at honest whoever writes the row.
create function private.lost_reports_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.description_updated_at := case when new.description is null then null else now() end;
  elsif new.description is distinct from old.description then
    new.description_updated_at := case when new.description is null then null else now() end;
  else
    new.description_updated_at := old.description_updated_at;
  end if;
  return new;
end;
$$;

revoke all on function private.lost_reports_before_write() from public;

create trigger lost_reports_before_write
before insert or update on public.lost_reports
for each row execute function private.lost_reports_before_write();

-- ---------------------------------------------------------------------------
-- lost_report_blocks (1-3 per report)
-- ---------------------------------------------------------------------------
create table public.lost_report_blocks (
  lost_report_id uuid not null references public.lost_reports (id) on delete cascade,
  block_id uuid not null references public.blocks (id) on delete cascade,
  primary key (lost_report_id, block_id)
);

create index lost_report_blocks_block_id_idx on public.lost_report_blocks (block_id);

alter table public.lost_report_blocks enable row level security;
revoke all on table public.lost_report_blocks from anon, authenticated;
grant select on table public.lost_report_blocks to authenticated;
grant all on table public.lost_report_blocks to service_role;

create policy "Owners read their own lost report blocks"
on public.lost_report_blocks for select
to authenticated
using (
  exists (
    select 1 from public.lost_reports lr
    where lr.id = lost_report_id and lr.owner_id = (select auth.uid())
  )
);

-- ---------------------------------------------------------------------------
-- matches
-- ---------------------------------------------------------------------------
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  found_post_id uuid not null references public.found_posts (id) on delete cascade,
  lost_report_id uuid not null references public.lost_reports (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Set when the owner was alerted (a new post matching their report, L4).
  notified_at timestamptz null,
  dismissed_by_owner boolean not null default false,
  constraint matches_one_per_pair unique (found_post_id, lost_report_id)
);

comment on table public.matches is
  'Found post <-> lost report matches (rule L3). Report owner reads their own; written by server functions only.';

create index matches_lost_report_id_idx on public.matches (lost_report_id);

alter table public.matches enable row level security;
revoke all on table public.matches from anon, authenticated;
grant select on table public.matches to authenticated;
grant all on table public.matches to service_role;

create policy "Owners read matches for their reports"
on public.matches for select
to authenticated
using (
  exists (
    select 1 from public.lost_reports lr
    where lr.id = lost_report_id and lr.owner_id = (select auth.uid())
  )
);

-- ---------------------------------------------------------------------------
-- claims.lost_report_id (column from phase 05) gets its foreign key.
-- ---------------------------------------------------------------------------
alter table public.claims
  add constraint claims_lost_report_id_fkey
  foreign key (lost_report_id) references public.lost_reports (id) on delete set null;

create index claims_lost_report_id_idx on public.claims (lost_report_id);

-- ---------------------------------------------------------------------------
-- Matching (rules L3-L5)
-- ---------------------------------------------------------------------------

-- Open lost reports a found post matches: same category, a report block near
-- the post's block, found inside the window. Never the finder's own reports,
-- nor reports of banned people.
create function private.find_matches_for_post(p_post_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select lr.id
  from public.found_posts fp
  join public.lost_reports lr on lr.category_id = fp.category_id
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

-- Open found posts a lost report matches (same rule, the other way round).
create function private.find_matches_for_report(p_report_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select fp.id
  from public.lost_reports lr
  join public.found_posts fp on fp.category_id = lr.category_id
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

revoke all on function private.find_matches_for_post(uuid) from public;
revoke all on function private.find_matches_for_report(uuid) from public;

-- "A water bottle was found in Block 33. Is it yours?"
create function private.found_alert_title(p_slug text, p_block_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(
    case p_slug
      when 'earphones' then 'Earphones were found in ' || p_block_name || '. Are they yours?'
      else
        case p_slug
          when 'water-bottle' then 'A water bottle'
          when 'umbrella-clothing' then 'An umbrella or clothing item'
          when 'phone' then 'A phone'
          when 'id-card' then 'An ID card'
          when 'wallet-keys' then 'A wallet or keys'
          when 'bag' then 'A bag'
          when 'laptop-charger' then 'A laptop or charger'
          else 'Something'
        end || ' was found in ' || p_block_name || '. Is it yours?'
    end,
    120
  );
$$;

revoke all on function private.found_alert_title(text, text) from public;

-- Rule L4: a new found post alerts the owners of matching lost reports at once.
-- One alert per owner, however many of their reports match.
create function private.found_posts_match_lost_reports()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if new.status not in ('with_finder', 'at_desk', 'left_in_place') then
    return null;
  end if;

  select private.found_alert_title(c.slug, b.name) into v_title
  from public.categories c, public.blocks b
  where c.id = new.category_id and b.id = new.block_id;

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

revoke all on function private.found_posts_match_lost_reports() from public;

create trigger found_posts_match_lost_reports
after insert on public.found_posts
for each row execute function private.found_posts_match_lost_reports();

-- ---------------------------------------------------------------------------
-- The claimant's earlier lost report (the "written before" tag). Every new
-- claim is linked to the claimant's newest report that matches the item and
-- was made before the post. Computed here, never taken from the caller.
-- ---------------------------------------------------------------------------
create function private.claims_link_lost_report()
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
    order by lr.created_at desc
    limit 1
  );
  return new;
end;
$$;

revoke all on function private.claims_link_lost_report() from public;

create trigger claims_link_lost_report
before insert on public.claims
for each row execute function private.claims_link_lost_report();

-- ---------------------------------------------------------------------------
-- Input checks for a lost report (rule L1). Raises check_violation with a
-- message the app shows as it is. Returns the distinct block ids.
-- p_anchor_day: the day "14 days back" counts from (today, or the day an
-- edited report was made).
-- ---------------------------------------------------------------------------
create function private.check_lost_input(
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

  return v_blocks;
end;
$$;

revoke all on function private.check_lost_input(uuid, uuid[], date, date, date) from public;

-- Description: optional, trimmed, up to 300 characters.
create function private.clean_lost_description(p_description text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p_description, ''), E' \t\r\n'), '');
begin
  if v is not null and char_length(v) > 300 then
    raise exception 'Keep it under 300 characters.' using errcode = 'check_violation';
  end if;
  if v is not null and v ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
    raise exception 'Use plain text only.' using errcode = 'check_violation';
  end if;
  return v;
end;
$$;

revoke all on function private.clean_lost_description(text) from public;

-- ---------------------------------------------------------------------------
-- O-1 search (works signed out). Open found posts of that category near the
-- chosen blocks: those found inside the window (L3, L5), plus any posted
-- 8-60 days ago, which may have moved (D4). Public columns only.
-- ---------------------------------------------------------------------------
create function private.search_found_posts(p_category_id uuid, p_block_ids uuid[], p_lost_from date, p_lost_to date)
returns table (
  short_id text, category_id uuid, block_id uuid, room_spot text, found_at timestamptz, created_at timestamptz,
  status text, desk_id uuid, id_initial character(1), closes_at timestamptz, photo_path text, thumb_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_blocks uuid[] := private.check_lost_input(
    p_category_id, p_block_ids, p_lost_from, p_lost_to, private.kolkata_day(now())
  );
begin
  return query
  select
    fp.short_id, fp.category_id, fp.block_id, fp.room_spot, fp.found_at, fp.created_at,
    fp.status, fp.desk_id, fp.id_initial, fp.closes_at,
    case when fp.photo_is_private then null else fp.photo_path end,
    case when fp.photo_is_private then null else fp.thumb_path end
  from public.found_posts fp
  where fp.category_id = p_category_id
    and fp.status in ('with_finder', 'at_desk', 'left_in_place')
    and fp.closes_at > now()
    and fp.block_id in (select n from unnest(v_blocks) as b, lateral private.near_block_ids(b) as n)
    and (
      private.lost_window_fits(fp.found_at, p_lost_from, p_lost_to)
      or fp.created_at between now() - interval '60 days' and now() - interval '8 days'
    )
  order by fp.created_at desc
  limit 60;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Looking for" (rule L6): category, block and days, grouped and counted by
-- people. Never a description, name or photo.
-- ---------------------------------------------------------------------------
create function private.looking_for()
returns table (category_id uuid, block_id uuid, lost_from date, lost_to date, people integer)
language sql
stable
security definer
set search_path = ''
as $$
  select lr.category_id, lrb.block_id, lr.lost_from, lr.lost_to, count(distinct lr.owner_id)::integer
  from public.lost_reports lr
  join public.lost_report_blocks lrb on lrb.lost_report_id = lr.id
  join public.blocks b on b.id = lrb.block_id and b.active
  join public.profiles p on p.id = lr.owner_id and p.status = 'active'
  where lr.status = 'open' and lr.expires_at > now()
  group by lr.category_id, lrb.block_id, lr.lost_from, lr.lost_to
  order by lr.lost_to desc, 5 desc
  limit 100;
$$;

-- The finder's live hint (L4): how many people lost this kind of thing near
-- this block, in a window an item found now fits. A number only.
create function private.count_lost_near(p_category_id uuid, p_block_id uuid)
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
    and exists (
      select 1 from public.lost_report_blocks lrb
      where lrb.lost_report_id = lr.id
        and lrb.block_id in (select private.near_block_ids(p_block_id))
    );
$$;

-- F-2: how many people were told about the caller's own new post.
create function private.count_post_matches(p_post_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct lr.owner_id)::integer
  from public.matches m
  join public.found_posts fp on fp.id = m.found_post_id
  join public.lost_reports lr on lr.id = m.lost_report_id
  where m.found_post_id = p_post_id
    and m.notified_at is not null
    and fp.finder_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Save, edit, close (rules L1, L2, L5)
-- ---------------------------------------------------------------------------

-- outcome 'saved' -> report_id, matches (open posts it fits now, L5)
-- outcome 'limit' -> already 3 open reports (L2)
create function private.save_lost_report(
  p_category_id uuid,
  p_block_ids uuid[],
  p_lost_from date,
  p_lost_to date,
  p_description text
)
returns table (report_id uuid, outcome text, matches integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_blocks uuid[];
  v_description text;
  v_open integer;
  v_id uuid;
  v_matches integer;
begin
  if v_uid is null then
    raise exception 'Sign in to save a lost report.' using errcode = 'insufficient_privilege';
  end if;
  if not private.is_active_member() then
    raise exception 'Finish signing in to save a lost report.' using errcode = 'insufficient_privilege';
  end if;

  v_blocks := private.check_lost_input(p_category_id, p_block_ids, p_lost_from, p_lost_to, private.kolkata_day(now()));
  v_description := private.clean_lost_description(p_description);

  -- Rule L2, counted with the profile row locked so two saves at once can't both slip under.
  perform 1 from public.profiles p where p.id = v_uid for update;
  select count(*) into v_open
  from public.lost_reports lr
  where lr.owner_id = v_uid and lr.status = 'open' and lr.expires_at > now();
  if v_open >= 3 then
    return query select null::uuid, 'limit'::text, 0;
    return;
  end if;

  insert into public.lost_reports (owner_id, category_id, lost_from, lost_to, description)
  values (v_uid, p_category_id, p_lost_from, p_lost_to, v_description)
  returning id into v_id;
  insert into public.lost_report_blocks (lost_report_id, block_id)
  select v_id, b from unnest(v_blocks) as b;

  insert into public.matches (found_post_id, lost_report_id)
  select m, v_id from private.find_matches_for_report(v_id) as m
  on conflict (found_post_id, lost_report_id) do nothing;
  get diagnostics v_matches = row_count;

  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (v_uid, 'lost_report_saved', 'lost_report', v_id::text, jsonb_build_object('matches', v_matches));

  return query select v_id, 'saved'::text, v_matches;
end;
$$;

-- Edit blocks, days and description of an open report. "14 days back" counts
-- from the day the report was made. Returns the number of open posts it fits.
create function private.update_lost_report(
  p_report_id uuid,
  p_block_ids uuid[],
  p_lost_from date,
  p_lost_to date,
  p_description text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_report record;
  v_blocks uuid[];
  v_description text;
  v_matches integer;
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in to edit your report.' using errcode = 'insufficient_privilege';
  end if;

  select lr.id, lr.category_id, lr.status, lr.created_at into v_report
  from public.lost_reports lr
  where lr.id = p_report_id and lr.owner_id = v_uid
  for update;
  if not found then
    raise exception 'Report not found.' using errcode = 'no_data_found';
  end if;
  if v_report.status <> 'open' then
    raise exception 'This report is closed.' using errcode = 'check_violation';
  end if;

  v_blocks := private.check_lost_input(
    v_report.category_id, p_block_ids, p_lost_from, p_lost_to, private.kolkata_day(v_report.created_at)
  );
  v_description := private.clean_lost_description(p_description);

  update public.lost_reports
  set lost_from = p_lost_from, lost_to = p_lost_to, description = v_description
  where id = p_report_id;
  delete from public.lost_report_blocks where lost_report_id = p_report_id and block_id <> all (v_blocks);
  insert into public.lost_report_blocks (lost_report_id, block_id)
  select p_report_id, b from unnest(v_blocks) as b
  on conflict do nothing;

  insert into public.matches (found_post_id, lost_report_id)
  select m, p_report_id from private.find_matches_for_report(p_report_id) as m
  on conflict (found_post_id, lost_report_id) do nothing;
  select count(*) into v_matches from private.find_matches_for_report(p_report_id);

  insert into public.activity_log (actor_id, action, target_type, target_id)
  values (v_uid, 'lost_report_edited', 'lost_report', p_report_id::text);

  return v_matches;
end;
$$;

-- Close: 'found' (got it back) or 'closed' (stopped looking).
create function private.close_lost_report(p_report_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'Sign in to close your report.' using errcode = 'insufficient_privilege';
  end if;
  if p_status is null or p_status not in ('found', 'closed') then
    raise exception 'Say why you''re closing it.' using errcode = 'check_violation';
  end if;

  update public.lost_reports
  set status = p_status, closed_at = now()
  where id = p_report_id and owner_id = v_uid and status = 'open';
  if not found then
    raise exception 'This report is already closed.' using errcode = 'check_violation';
  end if;

  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (v_uid, 'lost_report_closed', 'lost_report', p_report_id::text, jsonb_build_object('status', p_status));
end;
$$;

-- "Not mine": the owner hides a match. It never alerts or shows again.
create function private.dismiss_match(p_report_id uuid, p_short_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_post uuid;
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'Sign in first.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.lost_reports lr where lr.id = p_report_id and lr.owner_id = v_uid) then
    raise exception 'Report not found.' using errcode = 'no_data_found';
  end if;
  select fp.id into v_post from public.found_posts fp where fp.short_id = p_short_id;
  if v_post is null then
    raise exception 'That item isn''t here any more.' using errcode = 'no_data_found';
  end if;

  insert into public.matches (found_post_id, lost_report_id, dismissed_by_owner)
  values (v_post, p_report_id, true)
  on conflict (found_post_id, lost_report_id) do update set dismissed_by_owner = true;
end;
$$;

-- Matches for the caller's open reports, live (open posts that fit now), minus
-- any the owner dismissed. Public post columns only.
create function private.get_my_lost_matches()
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
    and not exists (
      select 1 from public.matches x
      where x.lost_report_id = lr.id and x.found_post_id = fp.id and x.dismissed_by_owner
    )
  order by fp.created_at desc
  limit 100;
$$;

revoke all on function private.check_lost_input(uuid, uuid[], date, date, date) from public;
revoke all on function private.search_found_posts(uuid, uuid[], date, date) from public;
revoke all on function private.looking_for() from public;
revoke all on function private.count_lost_near(uuid, uuid) from public;
revoke all on function private.count_post_matches(uuid) from public;
revoke all on function private.save_lost_report(uuid, uuid[], date, date, text) from public;
revoke all on function private.update_lost_report(uuid, uuid[], date, date, text) from public;
revoke all on function private.close_lost_report(uuid, text) from public;
revoke all on function private.dismiss_match(uuid, text) from public;
revoke all on function private.get_my_lost_matches() from public;

grant execute on function private.search_found_posts(uuid, uuid[], date, date) to anon, authenticated;
grant execute on function private.looking_for() to anon, authenticated;
grant execute on function private.count_lost_near(uuid, uuid) to anon, authenticated;
grant execute on function private.count_post_matches(uuid) to authenticated;
grant execute on function private.save_lost_report(uuid, uuid[], date, date, text) to authenticated;
grant execute on function private.update_lost_report(uuid, uuid[], date, date, text) to authenticated;
grant execute on function private.close_lost_report(uuid, text) to authenticated;
grant execute on function private.dismiss_match(uuid, text) to authenticated;
grant execute on function private.get_my_lost_matches() to authenticated;

-- ---------------------------------------------------------------------------
-- F-3: claims on my post, now with the claimant's earlier description, only
-- when the report and its text were written before the post.
-- ---------------------------------------------------------------------------
drop function public.get_post_claims(uuid);
drop function private.get_post_claims(uuid);

create function private.get_post_claims(p_post_id uuid)
returns table (
  id uuid, claimant_first_name text, answer text, note text, follow_up_question text, follow_up_answer text,
  status text, attempt smallint, created_at timestamptz, decided_at timestamptz, written_before text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, private.first_name_of(c.claimant_id), c.answer, c.note, c.follow_up_question, c.follow_up_answer,
    c.status, c.attempt, c.created_at, c.decided_at,
    case
      when lr.id is not null
        and lr.owner_id = c.claimant_id
        and lr.created_at < fp.created_at
        and lr.description_updated_at < fp.created_at
      then lr.description
    end
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  left join public.lost_reports lr on lr.id = c.lost_report_id
  where c.found_post_id = p_post_id and fp.finder_id = (select auth.uid())
  order by c.created_at;
$$;

revoke all on function private.get_post_claims(uuid) from public;
grant execute on function private.get_post_claims(uuid) to authenticated;

create function public.get_post_claims(p_post_id uuid)
returns table (
  id uuid, claimant_first_name text, answer text, note text, follow_up_question text, follow_up_answer text,
  status text, attempt smallint, created_at timestamptz, decided_at timestamptz, written_before text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_post_claims(p_post_id) $$;

revoke all on function public.get_post_claims(uuid) from public, anon;
grant execute on function public.get_post_claims(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Public wrappers (security invoker; the API calls these)
-- ---------------------------------------------------------------------------
create function public.search_found_posts(p_category_id uuid, p_block_ids uuid[], p_lost_from date, p_lost_to date)
returns table (
  short_id text, category_id uuid, block_id uuid, room_spot text, found_at timestamptz, created_at timestamptz,
  status text, desk_id uuid, id_initial character(1), closes_at timestamptz, photo_path text, thumb_path text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.search_found_posts(p_category_id, p_block_ids, p_lost_from, p_lost_to) $$;

create function public.get_looking_for()
returns table (category_id uuid, block_id uuid, lost_from date, lost_to date, people integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.looking_for() $$;

create function public.count_lost_near(p_category_id uuid, p_block_id uuid)
returns integer
language sql stable security invoker set search_path = ''
as $$ select private.count_lost_near(p_category_id, p_block_id) $$;

create function public.count_post_matches(p_post_id uuid)
returns integer
language sql stable security invoker set search_path = ''
as $$ select private.count_post_matches(p_post_id) $$;

create function public.save_lost_report(
  p_category_id uuid, p_block_ids uuid[], p_lost_from date, p_lost_to date, p_description text
)
returns table (report_id uuid, outcome text, matches integer)
language sql security invoker set search_path = ''
as $$ select * from private.save_lost_report(p_category_id, p_block_ids, p_lost_from, p_lost_to, p_description) $$;

create function public.update_lost_report(
  p_report_id uuid, p_block_ids uuid[], p_lost_from date, p_lost_to date, p_description text
)
returns integer
language sql security invoker set search_path = ''
as $$ select private.update_lost_report(p_report_id, p_block_ids, p_lost_from, p_lost_to, p_description) $$;

create function public.close_lost_report(p_report_id uuid, p_status text)
returns void
language sql security invoker set search_path = ''
as $$ select private.close_lost_report(p_report_id, p_status) $$;

create function public.dismiss_match(p_report_id uuid, p_short_id text)
returns void
language sql security invoker set search_path = ''
as $$ select private.dismiss_match(p_report_id, p_short_id) $$;

create function public.get_my_lost_matches()
returns table (
  lost_report_id uuid,
  short_id text, category_id uuid, block_id uuid, room_spot text, found_at timestamptz, created_at timestamptz,
  status text, desk_id uuid, id_initial character(1), closes_at timestamptz, photo_path text, thumb_path text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_my_lost_matches() $$;

revoke all on function public.search_found_posts(uuid, uuid[], date, date) from public;
revoke all on function public.get_looking_for() from public;
revoke all on function public.count_lost_near(uuid, uuid) from public;
revoke all on function public.count_post_matches(uuid) from public, anon;
revoke all on function public.save_lost_report(uuid, uuid[], date, date, text) from public, anon;
revoke all on function public.update_lost_report(uuid, uuid[], date, date, text) from public, anon;
revoke all on function public.close_lost_report(uuid, text) from public, anon;
revoke all on function public.dismiss_match(uuid, text) from public, anon;
revoke all on function public.get_my_lost_matches() from public, anon;

grant execute on function public.search_found_posts(uuid, uuid[], date, date) to anon, authenticated;
grant execute on function public.get_looking_for() to anon, authenticated;
grant execute on function public.count_lost_near(uuid, uuid) to anon, authenticated;
grant execute on function public.count_post_matches(uuid) to authenticated;
grant execute on function public.save_lost_report(uuid, uuid[], date, date, text) to authenticated;
grant execute on function public.update_lost_report(uuid, uuid[], date, date, text) to authenticated;
grant execute on function public.close_lost_report(uuid, text) to authenticated;
grant execute on function public.dismiss_match(uuid, text) to authenticated;
grant execute on function public.get_my_lost_matches() to authenticated;
