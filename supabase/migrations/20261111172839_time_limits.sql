-- Phase 10: time limits (rules E1, E2, C4, C4b, C5, RT3, L7, D4).
--
-- * The rules live in lib/rules/time.ts (pure, takes "now"). The tick
--   (POST /api/cron/tick) loads due rows, asks the rules what to do, then
--   applies each action through public.tick_apply, one transaction per action.
-- * tick_apply is for the server only (service_role). Each action locks its
--   row with FOR UPDATE SKIP LOCKED and re-checks its stamp or status, so two
--   ticks at once, or the same tick twice, never send a reminder twice.
-- * Timestamps come from the tick's "now" (p_now), so tests can fast-forward.
-- * New columns are server-only: finders can't write them (column grants on
--   found_posts cover room_spot, status, desk_id and hidden_question only).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.found_posts
  add column nudged_day7_at timestamptz null,
  add column nudged_day30_at timestamptz null,
  -- C4b: claims lapsed because the finder didn't answer for 7 days.
  add column finder_unresponsive boolean not null default false,
  -- "Keep it 7 more days": back in the recent feed until then (E1).
  add column feed_until timestamptz null;

comment on column public.found_posts.finder_unresponsive is
  'C4b: pending claims lapsed after 7 days without an answer. New claims wait until the finder answers "Still have it?".';
comment on column public.found_posts.feed_until is
  'Set by "Keep it 7 more days": the post shows in the recent feed until then, even if older than 7 days.';

alter table public.claims
  add column reminded_24h_at timestamptz null,
  add column reminded_72h_at timestamptz null,
  add column approved_at timestamptz null,
  add column collect_reminded_at timestamptz null,
  -- C4's clock restarts when the claimant answers a follow-up (the finder has a new answer to look at).
  add column follow_up_answered_at timestamptz null;

update public.claims set approved_at = decided_at where status = 'approved' and approved_at is null;

-- A lapsed claim is a time-out, not the owner's try: like a declined one it
-- doesn't use up an attempt (rule C1).
drop index public.claims_one_per_attempt_idx;
create unique index claims_one_per_attempt_idx on public.claims (found_post_id, claimant_id, attempt)
  where status not in ('declined', 'lapsed');

-- ---------------------------------------------------------------------------
-- Indexes for the tick's queries (each is a partial index on what it reads).
-- ---------------------------------------------------------------------------
create index found_posts_open_closes_at_idx on public.found_posts (closes_at)
  where status in ('with_finder', 'at_desk', 'left_in_place');
create index found_posts_nudge_due_idx on public.found_posts (created_at)
  where status = 'with_finder' and finder_id is not null;
create index claims_pending_created_at_idx on public.claims (created_at) where status = 'pending';
create index claims_approved_at_idx on public.claims (approved_at) where status = 'approved';
create index returns_unconfirmed_marked_at_idx on public.returns (marked_at)
  where owner_confirmed_at is null and not disputed and removed_at is null;
create index lost_reports_open_expires_at_idx on public.lost_reports (expires_at) where status = 'open';

-- ---------------------------------------------------------------------------
-- Triggers that keep the new fields honest whoever writes the row.
-- ---------------------------------------------------------------------------
create function private.claims_time_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    new.approved_at := now();
  end if;
  if new.follow_up_answer is not null and old.follow_up_answer is null then
    new.follow_up_answered_at := now();
    new.reminded_24h_at := null;
    new.reminded_72h_at := null;
  end if;
  return new;
end;
$$;

create trigger claims_time_fields
before update on public.claims
for each row execute function private.claims_time_fields();

-- Any change of where the item is ends the "finder not responding" tag.
create function private.found_posts_time_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.finder_unresponsive := false;
  end if;
  return new;
end;
$$;

create trigger found_posts_time_fields
before update of status on public.found_posts
for each row execute function private.found_posts_time_fields();

revoke all on function private.claims_time_fields() from public;
revoke all on function private.found_posts_time_fields() from public;

-- ---------------------------------------------------------------------------
-- public_found_posts gains feed_until (the feed) and finder_unresponsive (the
-- C4b tag on item pages). Same rules as before: public columns only, no
-- hidden posts, private photo paths blanked.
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
  finder_unresponsive boolean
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
    fp.finder_unresponsive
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
-- Claiming: nothing while the finder isn't responding (C4b), and lapsed
-- claims don't use up an attempt.
-- ---------------------------------------------------------------------------
create or replace function private.get_claim_question(p_short_id text)
returns table (is_own boolean, is_id_card boolean, question text, finder_first_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_post record;
begin
  if v_uid is null then
    raise exception 'Sign in to claim.' using errcode = 'insufficient_privilege';
  end if;
  -- A banned user's token works for up to an hour: no hidden questions for them.
  if not private.is_active_user() then
    raise exception 'Sign in again to claim.' using errcode = 'insufficient_privilege';
  end if;

  select fp.finder_id, fp.status, fp.closes_at, fp.hidden_question, fp.finder_unresponsive,
         c.slug = 'id-card' as is_id_card
  into v_post
  from public.found_posts fp
  join public.categories c on c.id = fp.category_id
  where fp.short_id = p_short_id and fp.status <> 'hidden';
  if not found then
    return;
  end if;

  if v_post.finder_id = v_uid then
    return query select true, v_post.is_id_card, null::text, null::text;
    return;
  end if;
  -- No finder account (a founder-seeded post), or a finder who stopped
  -- answering (C4b): nobody can check a claim in the app right now.
  if v_post.finder_id is null or v_post.finder_unresponsive
    or v_post.status <> 'with_finder' or v_post.closes_at <= now() then
    return;
  end if;

  return query select
    false,
    v_post.is_id_card,
    case when v_post.is_id_card then null else v_post.hidden_question end,
    private.first_name_of(v_post.finder_id);
end;
$$;

create or replace function private.submit_claim(p_short_id text, p_answer text, p_note text)
returns table (claim_id uuid, outcome text, paused_until timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_post record;
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_attempts integer;
  v_paused timestamptz;
  v_open integer;
  v_rejected integer;
  v_claim_id uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Sign in to claim.' using errcode = 'insufficient_privilege';
  end if;
  if not private.is_active_member() then
    raise exception 'Finish signing in to claim.' using errcode = 'insufficient_privilege';
  end if;

  select fp.id, fp.finder_id, fp.status, fp.closes_at, fp.short_id, fp.finder_unresponsive, c.slug as category_slug
  into v_post
  from public.found_posts fp
  join public.categories c on c.id = fp.category_id
  where fp.short_id = p_short_id
  for update of fp;
  if not found or v_post.status = 'hidden' then
    raise exception 'That item isn''t here any more.' using errcode = 'no_data_found';
  end if;
  if v_post.finder_id is null then
    raise exception 'Nobody can check a claim for this one in the app. Ask at the nearest desk.'
      using errcode = 'check_violation';
  end if;
  if v_post.finder_id = v_uid then
    raise exception 'This is your own post.' using errcode = 'check_violation';
  end if;
  -- Rule C7: at a desk the desk decides; left where found has nobody to decide.
  if v_post.status <> 'with_finder' or v_post.closes_at <= now() then
    raise exception 'This item can''t be claimed here any more.' using errcode = 'check_violation';
  end if;
  -- Rule C4b: the finder hasn't answered claims for a week.
  if v_post.finder_unresponsive then
    raise exception 'The finder hasn''t been replying, so this can''t be claimed here right now. Check the desks in its block.'
      using errcode = 'check_violation';
  end if;

  if v_answer is null then
    raise exception '%', case when v_post.category_slug = 'id-card'
      then 'Type the full name on the card.' else 'Answer the finder''s question.' end
      using errcode = 'check_violation';
  end if;
  if char_length(v_answer) > 120 then
    raise exception 'Keep your answer under 120 characters.' using errcode = 'check_violation';
  end if;
  if v_note is not null and char_length(v_note) > 200 then
    raise exception 'Keep the note under 200 characters.' using errcode = 'check_violation';
  end if;

  -- Rule C1: one claim at a time per item, and one more try after a rejection.
  if exists (
    select 1 from public.claims c
    where c.found_post_id = v_post.id and c.claimant_id = v_uid
      and c.status in ('pending', 'follow_up_asked', 'approved')
  ) then
    raise exception 'You''ve already claimed this item.' using errcode = 'check_violation';
  end if;
  -- Rejected and withdrawn claims use up an attempt; a claim declined because
  -- the finder moved the item (or approved someone else), or one that timed
  -- out (lapsed), doesn't.
  select count(*) into v_attempts
  from public.claims c
  where c.found_post_id = v_post.id and c.claimant_id = v_uid and c.status not in ('declined', 'lapsed');
  if v_attempts >= 2 then
    raise exception 'You''ve already tried twice for this item.' using errcode = 'check_violation';
  end if;

  -- Rule C2, counted with the profile row locked so two claims sent at once
  -- can't both slip under the limit.
  select p.claims_paused_until into v_paused
  from public.profiles p where p.id = v_uid
  for update;
  if v_paused is not null and v_paused > now() then
    return query select null::uuid, 'paused'::text, v_paused;
    return;
  end if;

  select
    count(*) filter (where c.status in ('pending', 'follow_up_asked')),
    count(*) filter (where c.status = 'rejected' and c.decided_at > now() - interval '30 days')
  into v_open, v_rejected
  from public.claims c
  where c.claimant_id = v_uid;

  if v_open >= 3 or v_rejected >= 5 then
    v_paused := now() + interval '7 days';
    update public.profiles set claims_paused_until = v_paused where id = v_uid;
    perform private.log_activity(v_uid, 'claim_limit_reached', v_post.id, jsonb_build_object(
      'open_claims', v_open, 'rejected_30_days', v_rejected, 'paused_until', v_paused
    ));
    return query select null::uuid, 'limit'::text, v_paused;
    return;
  end if;

  insert into public.claims (found_post_id, claimant_id, answer, note, attempt)
  values (v_post.id, v_uid, v_answer, v_note, v_attempts + 1)
  returning id into v_claim_id;

  v_name := private.first_name_of(v_uid);
  perform private.notify(
    v_post.finder_id,
    'claim_received',
    case when v_post.category_slug = 'id-card'
      then 'Someone claimed the ID card you found'
      else 'Someone claimed your ' || private.item_noun(v_post.category_slug) end,
    case
      when v_attempts = 1 then v_name || ' tried again with a different answer. See if it matches.'
      when v_post.category_slug = 'id-card' then v_name || ' typed the name on the card. Check it against the card.'
      else v_name || ' answered your question. See if it matches.'
    end,
    '/me/found/' || v_post.short_id
  );
  perform private.log_activity(v_uid, 'claim_sent', v_post.id, jsonb_build_object('claim_id', v_claim_id, 'attempt', v_attempts + 1));

  return query select v_claim_id, 'sent'::text, null::timestamptz;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tick actions. Each returns true when it changed something, false when the
-- row is locked by another tick or no longer needs the action.
-- Words: polite, never shaming (rule list in phase 10).
-- ---------------------------------------------------------------------------

-- "your bottle", "the ID card", "your item": the finder's word for the item.
create function private.found_item_words(p_slug text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_slug = 'id-card' then 'the ID card' else 'the ' || private.owner_item_noun(p_slug) end;
$$;

-- E1: "Still have it?" on day 7, one more nudge to drop it at a desk on day 30.
create function private.tick_post_nudge(p_post_id uuid, p_day integer, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_desk text;
  v_words text;
begin
  select fp.id, fp.short_id, fp.finder_id, fp.block_id, fp.nudged_day7_at, fp.nudged_day30_at, cat.slug
  into v
  from public.found_posts fp
  join public.categories cat on cat.id = fp.category_id
  where fp.id = p_post_id
    and fp.status = 'with_finder'
    and fp.finder_id is not null
    and fp.closes_at > p_now
  for update of fp skip locked;
  if not found then
    return false;
  end if;
  if (p_day = 7 and v.nudged_day7_at is not null) or (p_day = 30 and v.nudged_day30_at is not null) then
    return false;
  end if;

  v_words := private.found_item_words(v.slug);
  v_desk := private.nearest_desk_name(v.block_id);
  if p_day = 7 then
    update public.found_posts set nudged_day7_at = p_now, last_nudged_at = p_now where id = v.id;
    perform private.notify(
      v.finder_id, 'post_nudge',
      'Still have ' || v_words || '?',
      'It''s been a week. Keep it up 7 more days, tell us you dropped it at a desk, or close the post.',
      '/me/found/' || v.short_id || '/still-have-it'
    );
  else
    update public.found_posts
    set nudged_day30_at = p_now, nudged_day7_at = coalesce(nudged_day7_at, p_now), last_nudged_at = p_now
    where id = v.id;
    perform private.notify(
      v.finder_id, 'post_nudge',
      'Still have ' || v_words || '?',
      'It''s been a month. '
        || coalesce(v_desk || ' can keep it safe for its owner.', 'A desk can keep it safe for its owner.')
        || ' Or close the post if you no longer have it.',
      '/me/found/' || v.short_id || '/still-have-it'
    );
  end if;
  perform private.log_activity(null, 'post_nudged', v.id, jsonb_build_object('day', p_day));
  return true;
end;
$$;

-- E1 day 60 and E2 (left where found, 3 days): closes_at has passed.
create function private.tick_post_close(p_post_id uuid, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_note text;
  r record;
begin
  select fp.id, fp.short_id, fp.finder_id, fp.block_id, fp.status, cat.slug
  into v
  from public.found_posts fp
  join public.categories cat on cat.id = fp.category_id
  where fp.id = p_post_id
    and fp.status in ('with_finder', 'at_desk', 'left_in_place')
    and fp.closes_at <= p_now
  for update of fp skip locked;
  if not found then
    return false;
  end if;

  -- Open claims end with their own note (the status trigger would say the
  -- finder closed it, which isn't what happened).
  v_note := 'This post has closed after its time was up.'
    || coalesce(' If it''s yours, check ' || private.nearest_desk_name(v.block_id) || '.', '');
  for r in
    select c.id, c.claimant_id from public.claims c
    where c.found_post_id = v.id and c.status in ('pending', 'follow_up_asked')
    for update
  loop
    update public.claims set status = 'declined', decided_at = p_now, decision_note = v_note where id = r.id;
    perform private.notify(
      r.claimant_id, 'claim_declined',
      'About the ' || private.item_noun(v.slug) || ' you claimed',
      v_note,
      '/item/' || v.short_id || '/claim'
    );
  end loop;

  update public.found_posts set status = 'unclaimed_closed' where id = v.id;

  if v.status = 'with_finder' and v.finder_id is not null then
    perform private.notify(
      v.finder_id, 'post_closed',
      'Your post for ' || private.found_item_words(v.slug) || ' has closed',
      'It''s been up for 60 days, so it no longer shows in search. Thanks for posting it.',
      '/me/found/' || v.short_id
    );
  end if;
  perform private.log_activity(null, 'post_auto_closed', v.id, jsonb_build_object('was', v.status));
  return true;
end;
$$;

-- C4: the finder hasn't answered a claim in 24 hours, then 72 hours.
create function private.tick_claim_remind(p_claim_id uuid, p_hours integer, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_desk text;
  v_finder text;
  v_noun text;
begin
  -- Post first, then the claim: the same order as the claim functions.
  select fp.id as post_id, fp.short_id, fp.finder_id, fp.block_id, cat.slug
  into v
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where c.id = p_claim_id;
  if not found then
    return false;
  end if;
  perform 1 from public.found_posts fp
  where fp.id = v.post_id and fp.status = 'with_finder' and fp.finder_id is not null
  for update skip locked;
  if not found then
    return false;
  end if;
  perform 1 from public.claims c
  where c.id = p_claim_id and c.status = 'pending'
    and (case when p_hours = 24 then c.reminded_24h_at else c.reminded_72h_at end) is null
  for update skip locked;
  if not found then
    return false;
  end if;

  v_noun := case when v.slug = 'id-card' then 'the ID card you found' else 'your ' || private.owner_item_noun(v.slug) end;
  if p_hours = 24 then
    update public.claims set reminded_24h_at = p_now where id = p_claim_id;
    perform private.notify(
      v.finder_id, 'claim_reminder',
      'Someone thinks ' || v_noun || ' is theirs',
      'Take a look when you can.',
      '/me/found/' || v.short_id
    );
  else
    update public.claims
    set reminded_72h_at = p_now, reminded_24h_at = coalesce(reminded_24h_at, p_now)
    where id = p_claim_id;
    v_desk := private.nearest_desk_name(v.block_id);
    perform private.notify(
      v.finder_id, 'claim_reminder',
      'A claim on ' || v_noun || ' is still open',
      'Take a look when you can.'
        || coalesce(' If it''s easier, drop it at ' || v_desk || ' and the desk will check it''s theirs.', ''),
      '/me/found/' || v.short_id
    );
    v_finder := private.first_name_of(v.finder_id);
    perform private.notify(
      (select c.claimant_id from public.claims c where c.id = p_claim_id), 'claim_waiting',
      'The finder hasn''t replied yet',
      'We''ve reminded ' || v_finder || ' about your claim for the ' || private.item_noun(v.slug) || '.',
      '/item/' || v.short_id || '/claim'
    );
  end if;
  return true;
end;
$$;

-- C4b: a claim has waited 7 days. Every pending claim on the post lapses, the
-- post is tagged, claimants are pointed to the block's desks, the founder is told.
create function private.tick_finder_silent(p_post_id uuid, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_note text;
  v_count integer := 0;
  r record;
begin
  select fp.id, fp.short_id, fp.finder_id, fp.block_id, b.name as block_name, cat.slug
  into v
  from public.found_posts fp
  join public.blocks b on b.id = fp.block_id
  join public.categories cat on cat.id = fp.category_id
  where fp.id = p_post_id and fp.status = 'with_finder' and fp.finder_id is not null
  for update of fp skip locked;
  if not found then
    return false;
  end if;

  v_note := private.first_name_of(v.finder_id)
    || ' hasn''t replied for a week, so your claim has timed out. If it''s yours, check the desks in '
    || v.block_name || '.';
  for r in
    select c.id, c.claimant_id from public.claims c
    where c.found_post_id = v.id and c.status = 'pending'
    for update
  loop
    update public.claims set status = 'lapsed', decided_at = p_now, decision_note = v_note where id = r.id;
    perform private.notify(
      r.claimant_id, 'claim_lapsed',
      'About the ' || private.item_noun(v.slug) || ' you claimed',
      v_note,
      '/item/' || v.short_id || '/claim'
    );
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then
    return false;
  end if;

  update public.found_posts set finder_unresponsive = true where id = v.id;

  perform private.notify(
    v.finder_id, 'claims_lapsed',
    'Claims on ' || private.found_item_words(v.slug) || ' timed out',
    'Still have it? Keep it up, drop it at a desk, or close the post.',
    '/me/found/' || v.short_id || '/still-have-it'
  );
  insert into public.founder_alerts (kind, found_post_id, meta)
  values ('finder_not_responding', v.id, jsonb_build_object('short_id', v.short_id, 'claims_lapsed', v_count));
  perform private.log_activity(null, 'claims_lapsed', v.id, jsonb_build_object('claims', v_count));
  return true;
end;
$$;

-- C5: approved but not collected (no return marked). 72 hours: remind both.
-- 7 days: the approval lapses, the item reopens for other claims, the chat closes.
create function private.tick_approval(p_claim_id uuid, p_lapse boolean, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_finder text;
  v_owner text;
  v_noun text;
begin
  select c.found_post_id as post_id, c.claimant_id, fp.short_id, fp.finder_id, cat.slug
  into v
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where c.id = p_claim_id;
  if not found then
    return false;
  end if;
  perform 1 from public.found_posts fp
  where fp.id = v.post_id and fp.status = 'claimed'
  for update skip locked;
  if not found then
    return false;
  end if;
  perform 1 from public.claims c
  where c.id = p_claim_id and c.status = 'approved' and (p_lapse or c.collect_reminded_at is null)
  for update skip locked;
  if not found then
    return false;
  end if;
  -- A marked return is RT3's business, not this one's.
  if exists (select 1 from public.returns rt where rt.claim_id = p_claim_id) then
    return false;
  end if;

  v_finder := coalesce(private.first_name_of(v.finder_id), 'The finder');
  v_owner := coalesce(private.first_name_of(v.claimant_id), 'The owner');
  v_noun := private.item_noun(v.slug);

  if not p_lapse then
    update public.claims set collect_reminded_at = p_now where id = p_claim_id;
    perform private.notify(
      v.claimant_id, 'collect_reminder',
      'Have you got your ' || private.owner_item_noun(v.slug) || ' back yet?',
      'Agree a time and place with ' || v_finder || ' in the chat.',
      '/chat/' || p_claim_id::text
    );
    perform private.notify(
      v.finder_id, 'collect_reminder',
      'Has ' || v_owner || ' collected ' || private.found_item_words(v.slug) || '?',
      'Agree a time in the chat, or mark it returned once it''s done.',
      '/chat/' || p_claim_id::text
    );
    return true;
  end if;

  update public.claims
  set status = 'lapsed', decided_at = p_now,
      decision_note = 'The handover didn''t happen within 7 days, so this claim has ended. If it''s still yours, you can claim it again.'
  where id = p_claim_id;
  update public.found_posts set status = 'with_finder' where id = v.post_id;

  perform private.notify(
    v.claimant_id, 'approval_lapsed',
    'About the ' || v_noun || ' you claimed',
    'The handover didn''t happen within 7 days, so this claim has ended. If it''s still yours, you can claim it again.',
    '/item/' || v.short_id || '/claim'
  );
  perform private.notify(
    v.finder_id, 'approval_lapsed',
    'The claim on ' || private.found_item_words(v.slug) || ' has ended',
    'It wasn''t collected within 7 days, so your post is open for claims again.',
    '/me/found/' || v.short_id
  );
  perform private.log_activity(null, 'approval_lapsed', v.post_id, jsonb_build_object('claim_id', p_claim_id));
  return true;
end;
$$;

-- RT3: the finder marked it returned and the owner hasn't confirmed in 7 days.
-- The post closes as "returned, not confirmed": no count, no points.
create function private.tick_return_unconfirmed(p_return_id uuid, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select rt.found_post_id as post_id, rt.claim_id, fp.short_id, fp.finder_id, cat.slug
  into v
  from public.returns rt
  join public.found_posts fp on fp.id = rt.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where rt.id = p_return_id;
  if not found then
    return false;
  end if;
  perform 1 from public.found_posts fp where fp.id = v.post_id and fp.status = 'claimed' for update skip locked;
  if not found then
    return false;
  end if;
  -- A disputed return stays open for the founder (RT4).
  perform 1 from public.returns rt
  where rt.id = p_return_id and rt.owner_confirmed_at is null and not rt.disputed and rt.removed_at is null
  for update skip locked;
  if not found then
    return false;
  end if;

  update public.found_posts set status = 'returned_unconfirmed' where id = v.post_id;
  if v.finder_id is not null then
    perform private.notify(
      v.finder_id, 'return_unconfirmed',
      'We''ve closed the post for ' || private.found_item_words(v.slug),
      'The owner didn''t confirm within 7 days, so it''s closed as returned, not confirmed. Thanks for handing it back.',
      '/me/found/' || v.short_id
    );
  end if;
  perform private.log_activity(null, 'return_unconfirmed_closed', v.post_id, jsonb_build_object(
    'claim_id', v.claim_id, 'return_id', p_return_id
  ));
  return true;
end;
$$;

-- L7: "Still looking?" 5 days before a lost report expires (day 25), then expire.
create function private.tick_lost_report(p_report_id uuid, p_expire boolean, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select lr.id, lr.owner_id, lr.reminded_at, cat.slug
  into v
  from public.lost_reports lr
  join public.categories cat on cat.id = lr.category_id
  where lr.id = p_report_id and lr.status = 'open'
  for update of lr skip locked;
  if not found then
    return false;
  end if;

  if p_expire then
    update public.lost_reports set status = 'expired', closed_at = p_now where id = v.id;
    insert into public.activity_log (actor_id, action, target_type, target_id)
    values (null, 'lost_report_expired', 'lost_report', v.id::text);
    return true;
  end if;

  if v.reminded_at is not null then
    return false;
  end if;
  update public.lost_reports set reminded_at = p_now where id = v.id;
  perform private.notify(
    v.owner_id, 'lost_reminder',
    'Still looking for your ' || private.owner_item_noun(v.slug) || '?',
    'Your lost report closes in 5 days. Keep looking for 30 more days, or close it.',
    '/me?tab=lost'
  );
  return true;
end;
$$;

-- One entry point for the tick.
create function private.tick_apply(p_kind text, p_id uuid, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_id is null or p_now is null then
    raise exception 'tick_apply needs an id and a time' using errcode = 'check_violation';
  end if;
  return case p_kind
    when 'post_nudge_day7' then private.tick_post_nudge(p_id, 7, p_now)
    when 'post_nudge_day30' then private.tick_post_nudge(p_id, 30, p_now)
    when 'post_close' then private.tick_post_close(p_id, p_now)
    when 'claim_remind_24h' then private.tick_claim_remind(p_id, 24, p_now)
    when 'claim_remind_72h' then private.tick_claim_remind(p_id, 72, p_now)
    when 'finder_silent' then private.tick_finder_silent(p_id, p_now)
    when 'approval_remind' then private.tick_approval(p_id, false, p_now)
    when 'approval_lapse' then private.tick_approval(p_id, true, p_now)
    when 'return_unconfirmed' then private.tick_return_unconfirmed(p_id, p_now)
    when 'lost_remind' then private.tick_lost_report(p_id, false, p_now)
    when 'lost_expire' then private.tick_lost_report(p_id, true, p_now)
    else null
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Answers to the nudges.
-- ---------------------------------------------------------------------------

-- "Keep it 7 more days" (E1): back in the recent feed for 7 days and the
-- "finder not responding" tag goes. Only once the post is a week old, or
-- after its claims timed out.
create function private.keep_found_post(p_post_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_until timestamptz;
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in again to do that.' using errcode = 'insufficient_privilege';
  end if;
  select fp.id, fp.status, fp.created_at, fp.closes_at, fp.finder_unresponsive
  into v
  from public.found_posts fp
  where fp.id = p_post_id and fp.finder_id = v_uid
  for update;
  if not found then
    raise exception 'Post not found.' using errcode = 'no_data_found';
  end if;
  if v.status <> 'with_finder' or v.closes_at <= now() then
    raise exception 'This post isn''t with you any more.' using errcode = 'check_violation';
  end if;
  if v.created_at > now() - interval '7 days' and not v.finder_unresponsive then
    raise exception 'It''s still in the feed for now.' using errcode = 'check_violation';
  end if;

  v_until := least(now() + interval '7 days', v.closes_at);
  update public.found_posts
  set feed_until = v_until, last_nudged_at = now(), finder_unresponsive = false
  where id = v.id;
  perform private.log_activity(v_uid, 'post_kept', v.id, jsonb_build_object('feed_until', v_until));
  return v_until;
end;
$$;

-- "Keep looking for 30 more days" (L7).
create function private.extend_lost_report(p_report_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_until timestamptz := now() + interval '30 days';
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in to keep your report.' using errcode = 'insufficient_privilege';
  end if;
  update public.lost_reports
  set expires_at = v_until, reminded_at = null
  where id = p_report_id and owner_id = v_uid and status = 'open';
  if not found then
    raise exception 'This report is already closed.' using errcode = 'check_violation';
  end if;
  insert into public.activity_log (actor_id, action, target_type, target_id)
  values (v_uid, 'lost_report_extended', 'lost_report', p_report_id::text);
  return v_until;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and public wrappers.
-- ---------------------------------------------------------------------------
revoke all on function private.found_item_words(text) from public;
revoke all on function private.tick_post_nudge(uuid, integer, timestamptz) from public;
revoke all on function private.tick_post_close(uuid, timestamptz) from public;
revoke all on function private.tick_claim_remind(uuid, integer, timestamptz) from public;
revoke all on function private.tick_finder_silent(uuid, timestamptz) from public;
revoke all on function private.tick_approval(uuid, boolean, timestamptz) from public;
revoke all on function private.tick_return_unconfirmed(uuid, timestamptz) from public;
revoke all on function private.tick_lost_report(uuid, boolean, timestamptz) from public;
revoke all on function private.tick_apply(text, uuid, timestamptz) from public;
revoke all on function private.keep_found_post(uuid) from public;
revoke all on function private.extend_lost_report(uuid) from public;

grant execute on function private.tick_apply(text, uuid, timestamptz) to service_role;
grant execute on function private.keep_found_post(uuid) to authenticated;
grant execute on function private.extend_lost_report(uuid) to authenticated;

create function public.tick_apply(p_kind text, p_id uuid, p_now timestamptz)
returns boolean
language sql security invoker set search_path = ''
as $$ select private.tick_apply(p_kind, p_id, p_now) $$;

create function public.keep_found_post(p_post_id uuid)
returns timestamptz
language sql security invoker set search_path = ''
as $$ select private.keep_found_post(p_post_id) $$;

create function public.extend_lost_report(p_report_id uuid)
returns timestamptz
language sql security invoker set search_path = ''
as $$ select private.extend_lost_report(p_report_id) $$;

revoke all on function public.tick_apply(text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.keep_found_post(uuid) from public, anon;
revoke all on function public.extend_lost_report(uuid) from public, anon;

grant execute on function public.tick_apply(text, uuid, timestamptz) to service_role;
grant execute on function public.keep_found_post(uuid) to authenticated;
grant execute on function public.extend_lost_report(uuid) to authenticated;
