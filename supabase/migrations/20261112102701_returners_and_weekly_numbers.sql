-- Phase 12: the Returners list (R4) and the founder's weekly numbers.
-- No new tables.
--
-- * get_returners(p_now): this month's and last month's Returners, months in
--   Asia/Kolkata. Only people who turned on "Show me on the Returners list",
--   who are active (not banned) and who have at least one owner-confirmed
--   return in that month that wasn't removed as fake (promise 5, R5). Gives
--   first name, highest badge and the month's return count, nothing else:
--   never an id, surname, email or photo. Anyone may read it (it's public).
--   Turning the setting off, deleting the account or removing a fake return
--   changes the list at once: nothing is stored.
-- * weekly_numbers(p_now): the founder's Monday numbers for the last 7 days
--   and the 7 before (supabase/queries/weekly-numbers.sql calls it). Server
--   and SQL editor only.

-- ---------------------------------------------------------------------------
-- Returners
-- ---------------------------------------------------------------------------
create function private.returners(p_now timestamptz)
returns table (month text, first_name text, badge_level smallint, return_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      (date_trunc('month', p_now at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as this_start,
      ((date_trunc('month', p_now at time zone 'Asia/Kolkata') - interval '1 month') at time zone 'Asia/Kolkata') as last_start
  ),
  counted as (
    select
      case when r.owner_confirmed_at >= b.this_start then 'this' else 'last' end as month,
      r.finder_id,
      count(*)::integer as return_count,
      min(r.owner_confirmed_at) as first_return_at
    from public.returns r
    cross join bounds b
    where r.owner_confirmed_at is not null
      and r.removed_at is null
      and r.finder_id is not null
      and r.owner_confirmed_at >= b.last_start
      and r.owner_confirmed_at <= p_now
    group by 1, 2
  )
  select
    c.month,
    p.first_name,
    (select max(bg.level) from public.badges bg where bg.person_id = p.id)::smallint,
    c.return_count
  from counted c
  join public.profiles p on p.id = c.finder_id
  where p.on_returners_list
    and p.status = 'active'
    and p.first_name is not null
  order by c.month desc, c.return_count desc, c.first_return_at asc
  limit 200;
$$;

revoke all on function private.returners(timestamptz) from public;
grant execute on function private.returners(timestamptz) to anon, authenticated, service_role;

create function public.get_returners(p_now timestamptz default now())
returns table (month text, first_name text, badge_level smallint, return_count integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.returners(coalesce(p_now, now())) $$;

revoke all on function public.get_returners(timestamptz) from public;
grant execute on function public.get_returners(timestamptz) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Weekly numbers
-- ---------------------------------------------------------------------------
-- One row per number. last_7_days covers (p_now - 7 days, p_now];
-- previous_7_days the 7 days before. "Now" rows (open reports and the like)
-- leave previous_7_days empty. Sample posts never count; posts the founder
-- seeded from a desk count on their own row, not as found posts.
create function private.weekly_numbers(p_now timestamptz)
returns table (sort integer, metric text, last_7_days numeric, previous_7_days numeric, note text)
language sql
stable
security definer
set search_path = ''
as $$
  with w as (
    select 0 as wk, p_now - interval '7 days' as since, p_now as until
    union all
    select 1, p_now - interval '14 days', p_now - interval '7 days'
  ),
  real_posts as (
    select fp.* from public.found_posts fp
    where not fp.is_sample and not fp.seeded_by_founder
  ),
  -- Each finder's posts in order, so their first post can be left out of the median.
  numbered as (
    select fp.id, fp.created_at, fp.seconds_to_post,
           row_number() over (partition by fp.finder_id order by fp.created_at, fp.id) as nth
    from public.found_posts fp
    where not fp.is_sample and fp.finder_id is not null
  ),
  per_week as (
    select
      w.wk,
      (select count(*) from real_posts fp where fp.created_at > w.since and fp.created_at <= w.until) as posts,
      (select count(*) from public.found_posts fp
        where fp.seeded_by_founder and not fp.is_sample and fp.created_at > w.since and fp.created_at <= w.until) as seeded,
      (select count(*) from public.claims c join real_posts fp on fp.id = c.found_post_id
        where c.created_at > w.since and c.created_at <= w.until) as claims,
      (select count(*) from public.returns r left join public.found_posts fp on fp.id = r.found_post_id
        where r.owner_confirmed_at > w.since and r.owner_confirmed_at <= w.until
          and r.removed_at is null and not coalesce(fp.is_sample, false)) as returns,
      (select percentile_cont(0.5) within group (order by n.seconds_to_post)
        from numbered n join real_posts fp on fp.id = n.id
        where n.nth > 1 and n.seconds_to_post is not null
          and n.created_at > w.since and n.created_at <= w.until) as median_seconds,
      -- Only posts at least 72 hours old by p_now can be judged.
      (select round(100.0 * count(*) filter (where exists (
                select 1 from public.claims c
                where c.found_post_id = fp.id and c.created_at <= fp.created_at + interval '72 hours'))
              / nullif(count(*), 0))
        from real_posts fp
        where fp.created_at > w.since and fp.created_at <= w.until
          and fp.created_at <= p_now - interval '72 hours') as pct_claimed_72h,
      -- Claims at least 24 hours old by p_now, not withdrawn by the claimant.
      -- Answered = approved, rejected or declined (the finder chose someone
      -- else) within 24 hours, or a follow-up asked before the 24-hour
      -- reminder was due.
      (select round(100.0 * count(*) filter (where
                (c.status in ('approved', 'rejected', 'declined') and c.decided_at <= c.created_at + interval '24 hours')
                or (c.follow_up_question is not null and c.reminded_24h_at is null))
              / nullif(count(*), 0))
        from public.claims c join real_posts fp on fp.id = c.found_post_id
        where c.created_at > w.since and c.created_at <= w.until
          and c.created_at <= p_now - interval '24 hours'
          and c.status <> 'withdrawn') as pct_answered_24h
    from w
  )
  select 1, 'Confirmed returns (main number)',
         (select returns from per_week where wk = 0), (select returns from per_week where wk = 1),
         'Owner-confirmed, not removed as fake.'
  union all
  select 2, 'Found posts',
         (select posts from per_week where wk = 0), (select posts from per_week where wk = 1),
         'Not samples, not desk-seeded.'
  union all
  select 3, 'Desk-seeded posts',
         (select seeded from per_week where wk = 0), (select seeded from per_week where wk = 1),
         'Posted by the founder for a desk.'
  union all
  select 4, 'Claims',
         (select claims from per_week where wk = 0), (select claims from per_week where wk = 1),
         'On found posts.'
  union all
  select 5, 'Median seconds to post (returning finders)',
         (select round(median_seconds::numeric, 1) from per_week where wk = 0),
         (select round(median_seconds::numeric, 1) from per_week where wk = 1),
         'Each finder''s first post left out. Aim: 60 or less.'
  union all
  select 6, '% of found posts claimed within 72 hours',
         (select pct_claimed_72h from per_week where wk = 0), (select pct_claimed_72h from per_week where wk = 1),
         'Only posts at least 72 hours old.'
  union all
  select 7, '% of claims answered within 24 hours',
         (select pct_answered_24h from per_week where wk = 0), (select pct_answered_24h from per_week where wk = 1),
         'Only claims at least 24 hours old; withdrawn claims left out.'
  union all
  select 8, 'Open reports (now)',
         (select count(*) from public.reports where status = 'open'), null,
         'Handle within 24 hours (runbook: Reports).'
  union all
  select 9, 'Hidden posts (now)',
         (select count(*) from public.found_posts where hidden_at is not null), null,
         'Runbook: Hide or unhide a post.'
  union all
  select 10, 'Desk-seeded posts still open after 14 days (now)',
         (select count(*) from public.found_posts
           where seeded_by_founder and not is_sample
             and status in ('with_finder', 'at_desk', 'left_in_place')
             and created_at < p_now - interval '14 days'), null,
         'Rule E3: ask the desk, then close them (runbook).'
  union all
  select 11, 'Desks not checked in 30 days (now)',
         (select count(*) from public.desks
           where active and not is_sample
             and (last_checked_on is null or last_checked_on < (p_now at time zone 'Asia/Kolkata')::date - 30)), null,
         'Runbook: Monthly desk re-check.'
  order by 1;
$$;

revoke all on function private.weekly_numbers(timestamptz) from public;
grant execute on function private.weekly_numbers(timestamptz) to service_role;

-- For the tests (service role only). The founder runs the private function in
-- the SQL editor.
create function public.weekly_numbers(p_now timestamptz)
returns table (sort integer, metric text, last_7_days numeric, previous_7_days numeric, note text)
language sql stable security invoker set search_path = ''
as $$ select * from private.weekly_numbers(p_now) $$;

revoke all on function public.weekly_numbers(timestamptz) from public, anon, authenticated;
grant execute on function public.weekly_numbers(timestamptz) to service_role;
