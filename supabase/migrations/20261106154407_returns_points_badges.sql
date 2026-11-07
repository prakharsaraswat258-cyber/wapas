-- Phase 07: returns, points and badges (rules RT1-RT4, R1-R3, M3, promise 5;
-- permissions table in docs/blueprint/06-rules.md).
--
-- * returns: one row per handover. Either side may mark it (RT1); it counts
--   only once the owner confirms (RT2). The finder and the owner read their
--   own rows; nobody writes them directly.
-- * badges: 1, 5, 10 and 25 confirmed returns (R2). The owner of a badge reads
--   it; the public read for the Returners list arrives in phase 12.
-- * founder_alerts: things the founder must sort out by hand (a disputed
--   return, RT4). Server-only; the email arrives in phase 08.
-- * profiles.points changes only here (and by the founder, R5).
-- * Every state change runs in a security definer function in the unexposed
--   private schema that checks auth.uid() and locks the post row first, so a
--   double tap waits for the first and can't count twice. Thin security
--   invoker wrappers in public are what the API calls.
-- * get_return_count: the public number, owner-confirmed returns only.
-- * Each change to a return is broadcast on the chat's private topic, so the
--   other side's chat screen updates straight away.
--
-- A deleted post or account leaves its returns as anonymous rows (P3): every
-- reference is "on delete set null", so the public count never drops.

-- ---------------------------------------------------------------------------
-- returns
-- ---------------------------------------------------------------------------
create table public.returns (
  id uuid primary key default gen_random_uuid(),
  found_post_id uuid null unique references public.found_posts (id) on delete set null,
  claim_id uuid null unique references public.claims (id) on delete set null,
  finder_id uuid null references public.profiles (id) on delete set null,
  owner_id uuid null references public.profiles (id) on delete set null,
  marked_by text not null check (marked_by in ('finder', 'owner')),
  marked_at timestamptz not null default now(),
  owner_confirmed_at timestamptz null,
  thank_you text null check (
    thank_you is null
    or (thank_you = btrim(thank_you) and char_length(thank_you) between 1 and 140 and thank_you !~ '[[:cntrl:]]')
  ),
  points_given integer not null default 0 check (points_given in (0, 10)),
  -- The badge this return earned the finder, if any (shown on B-2).
  badge_level smallint null check (badge_level in (1, 5, 10, 25)),
  disputed boolean not null default false,
  constraint returns_points_need_owner check (points_given = 0 or owner_confirmed_at is not null),
  constraint returns_badge_needs_owner check (badge_level is null or owner_confirmed_at is not null),
  constraint returns_thanks_need_owner check (thank_you is null or owner_confirmed_at is not null)
);

comment on table public.returns is
  'Handovers (rules RT1-RT4). Counted and rewarded only once the owner confirms. Written only by the return functions.';

create index returns_finder_id_idx on public.returns (finder_id, owner_confirmed_at desc);
create index returns_owner_id_idx on public.returns (owner_id);
create index returns_confirmed_idx on public.returns (owner_confirmed_at) where owner_confirmed_at is not null;

alter table public.returns enable row level security;
revoke all on table public.returns from anon, authenticated;
grant select on table public.returns to authenticated;
grant all on table public.returns to service_role;

create policy "Finders and owners read their returns"
on public.returns for select
to authenticated
using ((select auth.uid()) in (finder_id, owner_id));

-- ---------------------------------------------------------------------------
-- badges
-- ---------------------------------------------------------------------------
create table public.badges (
  person_id uuid not null references public.profiles (id) on delete cascade,
  level smallint not null check (level in (1, 5, 10, 25)),
  earned_at timestamptz not null default now(),
  primary key (person_id, level)
);

comment on table public.badges is
  'Return badges (rule R2). Awarded only by confirm_return.';

alter table public.badges enable row level security;
revoke all on table public.badges from anon, authenticated;
grant select on table public.badges to authenticated;
grant all on table public.badges to service_role;

create policy "People read their own badges"
on public.badges for select
to authenticated
using (person_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- founder_alerts (server-only)
-- ---------------------------------------------------------------------------
create table public.founder_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind ~ '^[a-z_]+$'),
  found_post_id uuid null references public.found_posts (id) on delete set null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  emailed_at timestamptz null,
  resolved_at timestamptz null
);

comment on table public.founder_alerts is
  'For the founder to sort out by hand (RT4 disputed returns). Server-only; emailed from phase 08.';

create index founder_alerts_unsent_idx on public.founder_alerts (created_at) where emailed_at is null;

alter table public.founder_alerts enable row level security;
revoke all on table public.founder_alerts from anon, authenticated;
grant all on table public.founder_alerts to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The owner's word for their item: "your bottle", "your item".
create function private.owner_item_noun(p_slug text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(private.item_noun(p_slug), 'find'), 'item');
$$;

-- The approved claim and its post, with the post row locked (same order as
-- the claim functions, so two taps queue up). Only the finder and the approved
-- claimant get a row; anyone else hears the same "not here" as a missing claim.
create function private.lock_handover(p_claim_id uuid)
returns table (
  claim_id uuid, post_id uuid, short_id text, category_slug text,
  finder_id uuid, owner_id uuid, post_status text, is_finder boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_post_id uuid;
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in again to do that.' using errcode = 'insufficient_privilege';
  end if;
  select c.found_post_id into v_post_id from public.claims c where c.id = p_claim_id;
  if v_post_id is null then
    raise exception 'That handover isn''t here any more.' using errcode = 'no_data_found';
  end if;
  perform 1 from public.found_posts fp where fp.id = v_post_id for update;

  return query
  select c.id, fp.id, fp.short_id, cat.slug, fp.finder_id, c.claimant_id, fp.status, fp.finder_id = v_uid
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where c.id = p_claim_id
    and c.status = 'approved'
    and fp.status in ('claimed', 'returned')
    and fp.finder_id is not null
    and v_uid in (c.claimant_id, fp.finder_id);
  if not found then
    raise exception 'That handover isn''t here any more.' using errcode = 'no_data_found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- confirm_return: the owner says they got it back (RT2). One transaction:
-- the return is confirmed, the post becomes "returned", points (R1, R3) and a
-- badge (R2) go to the finder, and it's logged. A second call changes nothing.
--   outcome 'confirmed' -> just confirmed now
--   outcome 'already'   -> was confirmed before (no double count)
-- ---------------------------------------------------------------------------
create function private.confirm_return(p_claim_id uuid)
returns table (outcome text, return_id uuid, points_given integer, badge_level smallint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  r record;
  v_exists boolean;
  v_return_id uuid;
  v_points integer := 10;
  v_count integer;
  v_badge smallint;
  v_inserted integer;
  v_owner text;
begin
  select * into v from private.lock_handover(p_claim_id);
  if v.is_finder then
    raise exception 'Only the owner can confirm they got it back.' using errcode = 'check_violation';
  end if;

  select rt.id, rt.owner_confirmed_at, rt.points_given, rt.badge_level, rt.marked_by
  into r
  from public.returns rt
  where rt.claim_id = v.claim_id
  for update;
  v_exists := found;
  if v_exists and r.owner_confirmed_at is not null then
    return query select 'already'::text, r.id, r.points_given, r.badge_level;
    return;
  end if;

  -- Both people's rows locked, in id order, so two returns between the same
  -- pair confirmed at once can't both earn points.
  perform 1 from public.profiles p where p.id in (v.finder_id, v.owner_id) order by p.id for update;

  -- R3: only the first return between the same two people (either way round)
  -- in 30 days earns points. The return itself still counts.
  if exists (
    select 1 from public.returns x
    where x.owner_confirmed_at > now() - interval '30 days'
      and x.points_given > 0
      and (
        (x.finder_id = v.finder_id and x.owner_id = v.owner_id)
        or (x.finder_id = v.owner_id and x.owner_id = v.finder_id)
      )
  ) then
    v_points := 0;
  end if;

  if v_exists then
    update public.returns
    set owner_confirmed_at = now(), points_given = v_points
    where id = r.id;
    v_return_id := r.id;
  else
    insert into public.returns (found_post_id, claim_id, finder_id, owner_id, marked_by, owner_confirmed_at, points_given)
    values (v.post_id, v.claim_id, v.finder_id, v.owner_id, 'owner', now(), v_points)
    returning id into v_return_id;
  end if;

  update public.found_posts set status = 'returned' where id = v.post_id;
  if v_points > 0 then
    update public.profiles set points = points + v_points where id = v.finder_id;
  end if;

  -- R2: a badge at 1, 5, 10 and 25 confirmed returns.
  select count(*) into v_count
  from public.returns x
  where x.finder_id = v.finder_id and x.owner_confirmed_at is not null;
  if v_count in (1, 5, 10, 25) then
    insert into public.badges (person_id, level) values (v.finder_id, v_count::smallint)
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted > 0 then
      v_badge := v_count::smallint;
      update public.returns set badge_level = v_badge where id = v_return_id;
    end if;
  end if;

  v_owner := coalesce(private.first_name_of(v_uid), 'The owner');
  perform private.notify(
    v.finder_id, 'return_confirmed',
    v_owner || ' got it back',
    case when v_points > 0
      then 'Thank you for returning it. You earned ' || v_points || ' points.'
      else 'Thank you for returning it.' end,
    '/chat/' || v.claim_id::text
  );
  perform private.log_activity(v_uid, 'return_confirmed', v.post_id, jsonb_build_object(
    'claim_id', v.claim_id, 'return_id', v_return_id, 'points', v_points,
    'badge', v_badge, 'marked_by', case when v_exists then r.marked_by else 'owner' end
  ));

  return query select 'confirmed'::text, v_return_id, v_points, v_badge;
end;
$$;

-- ---------------------------------------------------------------------------
-- mark_returned (RT1): either side taps "returned". The finder's tap asks the
-- owner to confirm; the owner's tap is the confirmation.
--   outcome 'asked'     -> waiting for the owner
--   outcome 'disputed'  -> the owner already said "not yet" (founder told)
--   outcome 'confirmed' / 'already' -> as confirm_return
-- ---------------------------------------------------------------------------
create function private.mark_returned(p_claim_id uuid)
returns table (outcome text, return_id uuid, points_given integer, badge_level smallint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  r record;
  v_return_id uuid;
  v_finder text;
begin
  select * into v from private.lock_handover(p_claim_id);
  if not v.is_finder then
    return query select * from private.confirm_return(p_claim_id);
    return;
  end if;

  select rt.id, rt.owner_confirmed_at, rt.points_given, rt.badge_level, rt.disputed
  into r
  from public.returns rt
  where rt.claim_id = v.claim_id;
  if found then
    if r.owner_confirmed_at is not null then
      return query select 'already'::text, r.id, r.points_given, r.badge_level;
    else
      return query select case when r.disputed then 'disputed' else 'asked' end, r.id, 0, null::smallint;
    end if;
    return;
  end if;

  insert into public.returns (found_post_id, claim_id, finder_id, owner_id, marked_by)
  values (v.post_id, v.claim_id, v.finder_id, v.owner_id, 'finder')
  returning id into v_return_id;

  v_finder := coalesce(private.first_name_of(v_uid), 'The finder');
  perform private.notify(
    v.owner_id, 'return_marked',
    v_finder || ' says your ' || private.owner_item_noun(v.category_slug) || ' is back with you',
    'Got it back? Let ' || v_finder || ' know.',
    '/chat/' || v.claim_id::text
  );
  perform private.log_activity(v_uid, 'return_marked', v.post_id, jsonb_build_object(
    'claim_id', v.claim_id, 'return_id', v_return_id
  ));

  return query select 'asked'::text, v_return_id, 0, null::smallint;
end;
$$;

-- ---------------------------------------------------------------------------
-- dispute_return (RT4): the finder said it's returned, the owner says not yet.
-- The item stays open (status "claimed", chat open); the founder sorts it out.
-- ---------------------------------------------------------------------------
create function private.dispute_return(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  r record;
  v_owner text;
begin
  select * into v from private.lock_handover(p_claim_id);
  if v.is_finder then
    raise exception 'Only the owner can say that.' using errcode = 'check_violation';
  end if;
  select rt.id, rt.owner_confirmed_at, rt.disputed, rt.marked_by
  into r
  from public.returns rt
  where rt.claim_id = v.claim_id
  for update;
  if not found or r.marked_by <> 'finder' or r.owner_confirmed_at is not null then
    raise exception 'There''s nothing to answer here.' using errcode = 'check_violation';
  end if;
  if r.disputed then
    return;
  end if;

  update public.returns set disputed = true where id = r.id;

  insert into public.founder_alerts (kind, found_post_id, meta)
  values ('return_disputed', v.post_id, jsonb_build_object(
    'claim_id', v.claim_id, 'return_id', r.id, 'finder_id', v.finder_id, 'owner_id', v.owner_id
  ));
  perform private.log_activity(v_uid, 'return_disputed', v.post_id, jsonb_build_object(
    'claim_id', v.claim_id, 'return_id', r.id
  ));

  v_owner := coalesce(private.first_name_of(v_uid), 'The owner');
  perform private.notify(
    v.finder_id, 'return_disputed',
    v_owner || ' doesn''t have it yet',
    'We''ve let the founder know; they''ll email you both.',
    '/chat/' || v.claim_id::text
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- send_thank_you: once, after confirming, up to 140 characters.
-- ---------------------------------------------------------------------------
create function private.send_thank_you(p_claim_id uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  r record;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  select * into v from private.lock_handover(p_claim_id);
  if v.is_finder then
    raise exception 'Only the owner can say thanks here.' using errcode = 'check_violation';
  end if;
  select rt.id, rt.owner_confirmed_at, rt.thank_you
  into r
  from public.returns rt
  where rt.claim_id = v.claim_id
  for update;
  if not found or r.owner_confirmed_at is null then
    raise exception 'Confirm you got it back first.' using errcode = 'check_violation';
  end if;
  if r.thank_you is not null then
    raise exception 'You''ve already said thanks.' using errcode = 'check_violation';
  end if;
  if v_text is null then
    raise exception 'Type a few words of thanks.' using errcode = 'check_violation';
  end if;
  if char_length(v_text) > 140 then
    raise exception 'Keep it under 140 characters.' using errcode = 'check_violation';
  end if;
  if v_text ~ '[[:cntrl:]]' then
    raise exception 'Keep it to one line.' using errcode = 'check_violation';
  end if;

  update public.returns set thank_you = v_text where id = r.id;

  perform private.notify(
    v.finder_id, 'thank_you',
    coalesce(private.first_name_of(v_uid), 'The owner') || ' said thank you',
    'See what they wrote.',
    '/chat/' || v.claim_id::text
  );
  perform private.log_activity(v_uid, 'return_thanked', v.post_id, jsonb_build_object('claim_id', v.claim_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- The public number (promise 5): owner-confirmed returns, nothing else.
-- ---------------------------------------------------------------------------
create function private.return_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.returns where owner_confirmed_at is not null;
$$;

-- ---------------------------------------------------------------------------
-- Realtime: tell both chat screens that the handover changed. The payload is
-- just the claim id; each screen re-reads what it may see.
-- ---------------------------------------------------------------------------
create function private.returns_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.claim_id is not null then
    perform realtime.send(
      jsonb_build_object('claim_id', new.claim_id),
      'handover',
      'chat:' || new.claim_id::text,
      true
    );
  end if;
  return null;
end;
$$;

create trigger returns_broadcast
after insert or update on public.returns
for each row execute function private.returns_broadcast();

-- ---------------------------------------------------------------------------
-- Grants, then the public wrappers the API calls.
-- ---------------------------------------------------------------------------
revoke all on function private.owner_item_noun(text) from public;
revoke all on function private.lock_handover(uuid) from public;
revoke all on function private.confirm_return(uuid) from public;
revoke all on function private.mark_returned(uuid) from public;
revoke all on function private.dispute_return(uuid) from public;
revoke all on function private.send_thank_you(uuid, text) from public;
revoke all on function private.return_count() from public;
revoke all on function private.returns_broadcast() from public;

grant execute on function private.confirm_return(uuid) to authenticated;
grant execute on function private.mark_returned(uuid) to authenticated;
grant execute on function private.dispute_return(uuid) to authenticated;
grant execute on function private.send_thank_you(uuid, text) to authenticated;
grant execute on function private.return_count() to anon, authenticated;

create function public.confirm_return(p_claim_id uuid)
returns table (outcome text, return_id uuid, points_given integer, badge_level smallint)
language sql security invoker set search_path = ''
as $$ select * from private.confirm_return(p_claim_id) $$;

create function public.mark_returned(p_claim_id uuid)
returns table (outcome text, return_id uuid, points_given integer, badge_level smallint)
language sql security invoker set search_path = ''
as $$ select * from private.mark_returned(p_claim_id) $$;

create function public.dispute_return(p_claim_id uuid)
returns void
language sql security invoker set search_path = ''
as $$ select private.dispute_return(p_claim_id) $$;

create function public.send_thank_you(p_claim_id uuid, p_text text)
returns void
language sql security invoker set search_path = ''
as $$ select private.send_thank_you(p_claim_id, p_text) $$;

create function public.get_return_count()
returns integer
language sql stable security invoker set search_path = ''
as $$ select private.return_count() $$;

revoke all on function public.confirm_return(uuid) from public, anon;
revoke all on function public.mark_returned(uuid) from public, anon;
revoke all on function public.dispute_return(uuid) from public, anon;
revoke all on function public.send_thank_you(uuid, text) from public, anon;
revoke all on function public.get_return_count() from public;

grant execute on function public.confirm_return(uuid) to authenticated;
grant execute on function public.mark_returned(uuid) to authenticated;
grant execute on function public.dispute_return(uuid) to authenticated;
grant execute on function public.send_thank_you(uuid, text) to authenticated;
grant execute on function public.get_return_count() to anon, authenticated;
