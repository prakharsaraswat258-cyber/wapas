-- Phase 11: Wapas is safe to open to the whole campus.
--
-- * reports (A1, A2, A6, M2): anyone signed in reports a post, a chat message,
--   a claim on their post or the other person in a chat. Reports go through
--   public.report_content(), which checks the reporter can see the thing,
--   hides a post at 3 reports from 3 accounts, and leaves a founder_alerts row
--   (the app emails the founder at once; the tick retries if that failed).
--   An "abusive" report on a message hides it for the reporter straight away
--   (the messages select policy below).
-- * user_blocks (A3): the blocked person can't message you or claim your
--   items; an open chat between you closes and the item reopens for others.
-- * banned_email_hashes (A4): the founder bans by hand (private.ban_user); a
--   trigger on auth.users refuses sign-ups from a banned email.
-- * account deletion (P3): private.prepare_account_deletion() runs before the
--   server deletes the auth user (which cascades to everything personal).
-- * found_posts remembers the status a hidden post had, so the founder can
--   put it back (private.unhide_post).

-- ---------------------------------------------------------------------------
-- 1. Hidden posts remember what they were.
-- ---------------------------------------------------------------------------
alter table public.found_posts
  add column hidden_at timestamptz null,
  add column status_before_hidden text null
    check (status_before_hidden is null or status_before_hidden in (
      'with_finder', 'at_desk', 'left_in_place', 'claimed', 'returned', 'returned_unconfirmed', 'unclaimed_closed'
    ));

comment on column public.found_posts.status_before_hidden is
  'The status a post had when it was hidden (A2); private.unhide_post puts it back.';

-- Hiding a post doesn't decline its claims: they wait while the founder checks
-- it, and carry on if it comes back. (Before: any move away from with_finder,
-- including to hidden, declined them with "closed this post".)
drop trigger found_posts_decline_open_claims on public.found_posts;
create trigger found_posts_decline_open_claims
  after update of status on public.found_posts
  for each row
  when (old.status = 'with_finder' and new.status not in ('with_finder', 'hidden'))
  execute function private.found_posts_decline_open_claims();

-- ---------------------------------------------------------------------------
-- 2. Tables.
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  -- Deleting your account deletes your reports too (P3).
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'message', 'person', 'claim')),
  target_id uuid not null,
  -- The person the report is about (the finder, the sender, the claimant), for
  -- M2's "first time a warning, second time a ban". Null once they're deleted.
  about_id uuid null references public.profiles(id) on delete set null,
  -- The post it's about, for the founder's link.
  found_post_id uuid null references public.found_posts(id) on delete set null,
  reason text not null check (reason in ('fake_post', 'personal_data', 'abusive', 'scam', 'other')),
  note text null check (
    note is null or (
      char_length(note) between 1 and 300
      and note = btrim(note, E' \t\n')
      and note !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
    )
  ),
  status text not null default 'open' check (status in ('open', 'acted', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

comment on table public.reports is
  'Reports (A1). Inserted only through report_content(). Reporters read their own; the founder works them by hand (docs/runbook.md).';

create index reports_target_idx on public.reports (target_type, target_id);
create index reports_about_idx on public.reports (about_id) where about_id is not null;
create index reports_found_post_idx on public.reports (found_post_id) where found_post_id is not null;

alter table public.reports enable row level security;
revoke all on table public.reports from anon, authenticated;
grant select on table public.reports to authenticated;
grant select, insert, update, delete on table public.reports to service_role;

create policy "Reporters read their own reports"
on public.reports for select
to authenticated
using (reporter_id = (select auth.uid()));

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

comment on table public.user_blocks is
  'Blocks (A3). The blocked person can''t message the blocker or claim their items, and the other way round.';

create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;
revoke all on table public.user_blocks from anon, authenticated;
grant select, insert, delete on table public.user_blocks to authenticated;
grant select, insert, delete on table public.user_blocks to service_role;

create policy "Blockers see their own blocks"
on public.user_blocks for select
to authenticated
using (blocker_id = (select auth.uid()));

create policy "Members block for themselves"
on public.user_blocks for insert
to authenticated
with check (blocker_id = (select auth.uid()) and (select private.is_active_member()));

create policy "Blockers remove their own blocks"
on public.user_blocks for delete
to authenticated
using (blocker_id = (select auth.uid()));

create table public.banned_email_hashes (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  banned_at timestamptz not null default now()
);

comment on table public.banned_email_hashes is
  'SHA-256 of the lowercased email of banned people (A4). No client access; the sign-up trigger checks it.';

alter table public.banned_email_hashes enable row level security;
revoke all on table public.banned_email_hashes from anon, authenticated;
grant select, insert, delete on table public.banned_email_hashes to service_role;

-- ---------------------------------------------------------------------------
-- 3. Helpers.
-- ---------------------------------------------------------------------------
create function private.email_hash(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex');
$$;

create function private.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks ub
    where (ub.blocker_id = p_a and ub.blocked_id = p_b)
       or (ub.blocker_id = p_b and ub.blocked_id = p_a)
  );
$$;

revoke all on function private.email_hash(text) from public;
revoke all on function private.is_blocked_between(uuid, uuid) from public;
grant execute on function private.is_blocked_between(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Sign-up refuses banned emails (A4). Runs as the table owner so the auth
-- service can read banned_email_hashes.
-- ---------------------------------------------------------------------------
create function private.refuse_banned_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.email is not distinct from old.email then
    return new;
  end if;
  if exists (select 1 from public.banned_email_hashes b where b.email_hash = private.email_hash(new.email)) then
    raise exception 'This email can''t be used on Wapas.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.refuse_banned_email() from public;

create trigger refuse_banned_email
  before insert or update of email on auth.users
  for each row execute function private.refuse_banned_email();

-- ---------------------------------------------------------------------------
-- 5. Chats close when either side is blocked or banned (A3, A4).
-- ---------------------------------------------------------------------------
create or replace function private.is_chat_open_for_me(p_claim_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (
    select 1
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    join public.profiles cp on cp.id = c.claimant_id and cp.status = 'active'
    join public.profiles fpp on fpp.id = fp.finder_id and fpp.status = 'active'
    where c.id = p_claim_id
      and c.status = 'approved'
      and fp.status <> 'hidden'
      and (select auth.uid()) in (c.claimant_id, fp.finder_id)
      and not private.is_blocked_between(c.claimant_id, fp.finder_id)
  );
$$;

-- A6: a message the reader reported as abusive is gone for them at once.
drop policy "Chat participants read messages" on public.messages;
create policy "Chat participants read messages"
on public.messages for select
to authenticated
using (
  private.is_chat_open_for_me(claim_id)
  and not exists (
    select 1 from public.reports r
    where r.reporter_id = (select auth.uid())
      and r.target_type = 'message'
      and r.target_id = messages.id
      and r.reason = 'abusive'
  )
);

-- get_chat says whether a block closed the chat, and whether it was mine.
drop function public.get_chat(uuid);
drop function private.get_chat(uuid);

create function private.get_chat(p_claim_id uuid)
returns table (
  claim_id uuid, claim_status text, is_finder boolean, other_first_name text, found_post_id uuid,
  short_id text, category_id uuid, block_id uuid, post_status text, desk_id uuid,
  photo_path text, thumb_path text, photo_is_private boolean, blocked boolean, i_blocked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.status, fp.finder_id = (select auth.uid()),
    private.first_name_of(case when fp.finder_id = (select auth.uid()) then c.claimant_id else fp.finder_id end),
    fp.id, fp.short_id, fp.category_id, fp.block_id, fp.status, fp.desk_id,
    case when fp.status = 'hidden' then null else fp.photo_path end,
    case when fp.status = 'hidden' then null else fp.thumb_path end,
    fp.photo_is_private,
    private.is_blocked_between(c.claimant_id, fp.finder_id),
    exists (
      select 1 from public.user_blocks ub
      where ub.blocker_id = (select auth.uid())
        and ub.blocked_id = case when fp.finder_id = (select auth.uid()) then c.claimant_id else fp.finder_id end
    )
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.id = p_claim_id
    and (select auth.uid()) in (c.claimant_id, fp.finder_id)
    and (c.status in ('approved', 'lapsed') or exists (select 1 from public.messages m where m.claim_id = c.id));
$$;

revoke all on function private.get_chat(uuid) from public;
grant execute on function private.get_chat(uuid) to authenticated;

create function public.get_chat(p_claim_id uuid)
returns table (
  claim_id uuid, claim_status text, is_finder boolean, other_first_name text, found_post_id uuid,
  short_id text, category_id uuid, block_id uuid, post_status text, desk_id uuid,
  photo_path text, thumb_path text, photo_is_private boolean, blocked boolean, i_blocked boolean
)
language sql
stable
set search_path = ''
as $$ select * from private.get_chat(p_claim_id) $$;

revoke all on function public.get_chat(uuid) from public, anon;
grant execute on function public.get_chat(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Claims: no claiming across a block (A3). Same functions as phase 10, plus
-- the block check.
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
  -- No finder account (a founder-seeded post), a finder who stopped answering
  -- (C4b), or a block between the two of you (A3): nothing to claim here.
  if v_post.finder_id is null or v_post.finder_unresponsive
    or v_post.status <> 'with_finder' or v_post.closes_at <= now()
    or private.is_blocked_between(v_uid, v_post.finder_id) then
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
  -- Rule A3: no claims across a block, either way round.
  if private.is_blocked_between(v_uid, v_post.finder_id) then
    raise exception 'You can''t claim this item. If it''s yours, ask at the nearest desk.'
      using errcode = 'check_violation';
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
-- 7. Hide, unhide (A2, A6, PO4) and ban (A4). The hide and unhide functions
-- are called by report_content and by the founder from the SQL editor
-- (docs/runbook.md); ban_user only by the founder.
-- ---------------------------------------------------------------------------
create function private.hide_post(p_post_id uuid, p_meta jsonb default '{}'::jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select fp.status into v_status from public.found_posts fp where fp.id = p_post_id for update;
  if not found or v_status = 'hidden' then
    return false;
  end if;
  update public.found_posts
  set status_before_hidden = v_status, hidden_at = now(), status = 'hidden'
  where id = p_post_id;
  perform private.log_activity(null, 'post_hidden', p_post_id, p_meta || jsonb_build_object('was', v_status));
  return true;
end;
$$;

create function private.unhide_post(p_short_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select fp.id, fp.status, fp.status_before_hidden into v
  from public.found_posts fp where fp.short_id = p_short_id for update;
  if not found then
    raise exception 'No post %', p_short_id;
  end if;
  if v.status <> 'hidden' then
    return v.status;
  end if;
  update public.found_posts
  set status = coalesce(v.status_before_hidden, 'unclaimed_closed'), status_before_hidden = null, hidden_at = null
  where id = v.id;
  -- The reports that hid it are dealt with: new reports count from zero.
  update public.reports set status = 'dismissed'
  where target_type = 'post' and target_id = v.id and status = 'open';
  perform private.log_activity(null, 'post_unhidden', v.id, jsonb_build_object('by', 'founder'));
  return coalesce(v.status_before_hidden, 'unclaimed_closed');
end;
$$;

create function private.ban_user(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select u.email into v_email from auth.users u where u.id = p_user_id;
  update public.profiles set status = 'banned' where id = p_user_id;
  if not found then
    raise exception 'No profile %', p_user_id;
  end if;
  if v_email is not null then
    insert into public.banned_email_hashes (email_hash)
    values (private.email_hash(v_email))
    on conflict (email_hash) do nothing;
  end if;
  -- Their open claims end quietly: a finder must never approve a banned person.
  update public.claims
  set status = 'declined', decided_at = now(), decision_note = 'This claim has ended.'
  where claimant_id = p_user_id and status in ('pending', 'follow_up_asked');
  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (null, 'user_banned', 'profile', p_user_id::text, jsonb_build_object('reason', p_reason, 'by', 'founder'));
end;
$$;

create function private.unban_user(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select u.email into v_email from auth.users u where u.id = p_user_id;
  update public.profiles set status = 'active' where id = p_user_id;
  if v_email is not null then
    delete from public.banned_email_hashes where email_hash = private.email_hash(v_email);
  end if;
  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (null, 'user_unbanned', 'profile', p_user_id::text, jsonb_build_object('reason', p_reason, 'by', 'founder'));
end;
$$;

revoke all on function private.hide_post(uuid, jsonb) from public;
revoke all on function private.unhide_post(text) from public;
revoke all on function private.ban_user(uuid, text) from public;
revoke all on function private.unban_user(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- 8. Reports (A1, A2, A6, M2).
--   p_target_type 'post'    → p_ref is the post's short id (not your own post)
--   p_target_type 'message' → p_ref is a message id in a chat you're in (not yours)
--   p_target_type 'claim'   → p_ref is a claim on your post
--   p_target_type 'person'  → p_ref is a claim you're part of; the report is
--                             about the other person
-- ---------------------------------------------------------------------------
create function private.report_content(p_target_type text, p_ref text, p_reason text, p_note text)
returns table (
  report_id uuid, outcome text, founder_alert_id uuid, short_id text, post_hidden boolean,
  post_reports integer, message_body text, earlier_scam_reports integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n'), '');
  v_ref text := btrim(coalesce(p_ref, ''));
  v_target uuid;
  v_about uuid;
  v_post_id uuid;
  v_short text;
  v_body text;
  v_report uuid;
  v_alert uuid;
  v_count integer := 0;
  v_hidden boolean := false;
  v_scam integer := 0;
  r record;
begin
  if v_uid is null then
    raise exception 'Sign in to report.' using errcode = 'insufficient_privilege';
  end if;
  if not private.is_active_member() then
    raise exception 'Finish signing in to report.' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or p_reason not in ('fake_post', 'personal_data', 'abusive', 'scam', 'other') then
    raise exception 'Pick a reason.' using errcode = 'check_violation';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'Keep the note under 300 characters.' using errcode = 'check_violation';
  end if;
  if v_note is not null and v_note ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
    raise exception 'Take out the odd characters in the note.' using errcode = 'check_violation';
  end if;

  if p_target_type = 'post' then
    select fp.id, fp.finder_id, fp.short_id into r
    from public.found_posts fp where fp.short_id = v_ref
    for update;
    if not found then
      raise exception 'That post isn''t here any more.' using errcode = 'no_data_found';
    end if;
    if r.finder_id = v_uid then
      raise exception 'This is your own post.' using errcode = 'check_violation';
    end if;
    v_target := r.id; v_about := r.finder_id; v_post_id := r.id; v_short := r.short_id;
  else
    if v_ref !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'That isn''t here any more.' using errcode = 'no_data_found';
    end if;
    if p_target_type = 'message' then
      select m.id, m.sender_id, m.body, c.claimant_id, fp.finder_id, fp.id as post_id, fp.short_id into r
      from public.messages m
      join public.claims c on c.id = m.claim_id
      join public.found_posts fp on fp.id = c.found_post_id
      where m.id = v_ref::uuid;
      if not found or v_uid not in (r.claimant_id, r.finder_id) then
        raise exception 'That message isn''t here any more.' using errcode = 'no_data_found';
      end if;
      if r.sender_id = v_uid then
        raise exception 'You can''t report your own message.' using errcode = 'check_violation';
      end if;
      v_target := r.id; v_about := r.sender_id; v_post_id := r.post_id; v_short := r.short_id; v_body := r.body;
    elsif p_target_type in ('claim', 'person') then
      select c.id, c.claimant_id, fp.finder_id, fp.id as post_id, fp.short_id into r
      from public.claims c
      join public.found_posts fp on fp.id = c.found_post_id
      where c.id = v_ref::uuid;
      if not found
        or (p_target_type = 'claim' and r.finder_id is distinct from v_uid)
        or (p_target_type = 'person' and v_uid not in (r.claimant_id, r.finder_id))
        or (p_target_type = 'person' and r.finder_id is null) then
        raise exception 'That isn''t here any more.' using errcode = 'no_data_found';
      end if;
      v_post_id := r.post_id; v_short := r.short_id;
      if p_target_type = 'claim' then
        v_target := r.id; v_about := r.claimant_id;
      else
        v_about := case when r.finder_id = v_uid then r.claimant_id else r.finder_id end;
        v_target := v_about;
      end if;
    else
      raise exception 'Pick what to report.' using errcode = 'check_violation';
    end if;
  end if;

  insert into public.reports (reporter_id, target_type, target_id, about_id, found_post_id, reason, note)
  values (v_uid, p_target_type, v_target, v_about, v_post_id, p_reason, v_note)
  on conflict (reporter_id, target_type, target_id) do nothing
  returning id into v_report;

  if v_report is null then
    return query select null::uuid, 'already'::text, null::uuid, v_short, false, 0, null::text, 0;
    return;
  end if;

  -- A2: 3 reports from 3 different accounts hide the post until the founder looks.
  if p_target_type = 'post' then
    select count(distinct rp.reporter_id)::integer into v_count
    from public.reports rp
    where rp.target_type = 'post' and rp.target_id = v_target and rp.status <> 'dismissed';
    if v_count >= 3 then
      v_hidden := private.hide_post(v_target, jsonb_build_object('auto', true, 'reports', v_count));
    end if;
    select fp.status = 'hidden' into v_hidden from public.found_posts fp where fp.id = v_target;
  end if;

  -- M2: how many earlier money reports about the same person.
  if p_reason = 'scam' and v_about is not null then
    select count(*)::integer into v_scam
    from public.reports rp
    where rp.about_id = v_about and rp.reason = 'scam' and rp.id <> v_report and rp.status <> 'dismissed';
  end if;

  insert into public.founder_alerts (kind, found_post_id, meta)
  values ('report', v_post_id, jsonb_build_object(
    'report_id', v_report, 'reason', p_reason, 'target_type', p_target_type,
    'urgent', (p_reason = 'abusive' and p_target_type = 'message'),
    'post_reports', v_count, 'hidden', v_hidden, 'earlier_scam_reports', v_scam
  ))
  returning id into v_alert;

  perform private.log_activity(v_uid, 'report_sent', v_post_id, jsonb_build_object(
    'report_id', v_report, 'target_type', p_target_type, 'reason', p_reason
  ));

  return query select v_report, 'sent'::text, v_alert, v_short, v_hidden, v_count, v_body, v_scam;
end;
$$;

revoke all on function private.report_content(text, text, text, text) from public;
grant execute on function private.report_content(text, text, text, text) to authenticated;

create function public.report_content(p_target_type text, p_ref text, p_reason text, p_note text)
returns table (
  report_id uuid, outcome text, founder_alert_id uuid, short_id text, post_hidden boolean,
  post_reports integer, message_body text, earlier_scam_reports integer
)
language sql
set search_path = ''
as $$ select * from private.report_content(p_target_type, p_ref, p_reason, p_note) $$;

revoke all on function public.report_content(text, text, text, text) from public, anon;
grant execute on function public.report_content(text, text, text, text) to authenticated;

-- The item page says "This post is being checked" instead of a 404 (A2).
create function private.post_is_hidden(p_short_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.found_posts fp where fp.short_id = p_short_id and fp.status = 'hidden');
$$;

revoke all on function private.post_is_hidden(text) from public;
grant execute on function private.post_is_hidden(text) to anon, authenticated;

create function public.post_is_hidden(p_short_id text)
returns boolean
language sql
stable
set search_path = ''
as $$ select private.post_is_hidden(p_short_id) $$;

revoke all on function public.post_is_hidden(text) from public;
grant execute on function public.post_is_hidden(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. Blocks (A3). The trigger does the closing, so a block made by any path
-- has the same effect.
-- ---------------------------------------------------------------------------
create function private.user_blocks_close_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_noun text;
  v_closing boolean;
begin
  for r in
    select c.id, c.status, c.claimant_id, fp.id as post_id, fp.finder_id, fp.status as post_status,
           fp.short_id, fp.closes_at, fp.block_id, cat.slug
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    join public.categories cat on cat.id = fp.category_id
    where c.status in ('pending', 'follow_up_asked', 'approved')
      and (
        (c.claimant_id = new.blocked_id and fp.finder_id = new.blocker_id)
        or (c.claimant_id = new.blocker_id and fp.finder_id = new.blocked_id)
      )
    order by fp.id
    for update of c, fp
  loop
    v_noun := private.item_noun(r.slug);
    if r.status in ('pending', 'follow_up_asked') then
      update public.claims
      set status = 'declined', decided_at = now(), decision_note = 'This claim has ended.'
      where id = r.id;
      if r.claimant_id = new.blocked_id then
        perform private.notify(
          r.claimant_id, 'claim_ended',
          'About the ' || v_noun || ' you claimed',
          'This claim has ended.'
            || coalesce(' If it''s yours, check ' || private.nearest_desk_name(r.block_id) || '.', ''),
          '/item/' || r.short_id || '/claim'
        );
      end if;
    elsif r.post_status = 'claimed' and not exists (select 1 from public.returns rt where rt.claim_id = r.id) then
      -- An approved claim with no handover yet: the chat closes and the item
      -- reopens for others (or closes, if its time is up).
      v_closing := r.closes_at <= now();
      update public.claims
      set status = 'declined', decided_at = now(), decision_note = 'This chat has closed, so the claim has ended.'
      where id = r.id;
      update public.found_posts
      set status = case when v_closing then 'unclaimed_closed' else 'with_finder' end
      where id = r.post_id;
      perform private.notify(
        new.blocked_id, 'chat_closed',
        'The chat about the ' || v_noun || ' has closed',
        case when new.blocked_id = r.claimant_id
          then 'This claim has ended.'
            || coalesce(' If it''s yours, check ' || private.nearest_desk_name(r.block_id) || '.', '')
          else 'The claim has ended.' || case when v_closing then '' else ' Your post is open for claims again.' end
        end,
        case when new.blocked_id = r.claimant_id then '/item/' || r.short_id || '/claim' else '/me/found/' || r.short_id end
      );
    end if;
    -- An approved claim with a handover already marked: the chat just closes
    -- (is_chat_open_for_me), and the return goes on as it was.
  end loop;

  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (new.blocker_id, 'person_blocked', 'profile', new.blocked_id::text, '{}'::jsonb);
  return null;
end;
$$;

revoke all on function private.user_blocks_close_contact() from public;

create trigger user_blocks_close_contact
  after insert on public.user_blocks
  for each row execute function private.user_blocks_close_contact();

-- Block or unblock "the other person" on a claim you're part of (the app only
-- ever knows first names, never ids). Returns their first name.
create function private.set_block(p_claim_id uuid, p_block boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_other uuid;
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in again to do that.' using errcode = 'insufficient_privilege';
  end if;
  select c.claimant_id, fp.finder_id into v
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.id = p_claim_id;
  if not found or v_uid not in (v.claimant_id, v.finder_id) or v.finder_id is null then
    raise exception 'That isn''t here any more.' using errcode = 'no_data_found';
  end if;
  v_other := case when v.finder_id = v_uid then v.claimant_id else v.finder_id end;
  if p_block then
    insert into public.user_blocks (blocker_id, blocked_id) values (v_uid, v_other)
    on conflict do nothing;
  else
    delete from public.user_blocks where blocker_id = v_uid and blocked_id = v_other;
    if found then
      insert into public.activity_log (actor_id, action, target_type, target_id, meta)
      values (v_uid, 'person_unblocked', 'profile', v_other::text, '{}'::jsonb);
    end if;
  end if;
  return private.first_name_of(v_other);
end;
$$;

revoke all on function private.set_block(uuid, boolean) from public;
grant execute on function private.set_block(uuid, boolean) to authenticated;

create function public.set_block(p_claim_id uuid, p_block boolean)
returns text
language sql
set search_path = ''
as $$ select private.set_block(p_claim_id, p_block) $$;

revoke all on function public.set_block(uuid, boolean) from public, anon;
grant execute on function public.set_block(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Account deletion (P3). Server code (secret key) calls this, then removes
-- the person's photos and deletes the auth user, which cascades to the
-- profile, posts, answers, lost reports, claims, messages, subscriptions,
-- notifications, badges, blocks and reports. Confirmed returns stay as
-- anonymous rows (profiles_anonymise_returns + on delete set null).
-- Here: chats where they're the approved owner close and the item reopens,
-- with the finder told. (Claimants on their own posts are told by
-- found_posts_tell_claimants_on_delete.)
-- ---------------------------------------------------------------------------
create function private.prepare_account_deletion(p_user_id uuid)
returns table (posts integer, lost_reports integer, claims integer, open_chats integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_name text := coalesce(private.first_name_of(p_user_id), 'The owner');
  v_closing boolean;
  v_reopened boolean;
  v_chats integer := 0;
begin
  for r in
    select c.id, fp.id as post_id, fp.finder_id, fp.status as post_status, fp.short_id, fp.closes_at, cat.slug
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    join public.categories cat on cat.id = fp.category_id
    where c.claimant_id = p_user_id and c.status = 'approved'
    order by fp.id
    for update of c, fp
  loop
    v_chats := v_chats + 1;
    v_reopened := false;
    if r.post_status = 'claimed' and not exists (select 1 from public.returns rt where rt.claim_id = r.id) then
      v_closing := r.closes_at <= now();
      v_reopened := not v_closing;
      update public.found_posts
      set status = case when v_closing then 'unclaimed_closed' else 'with_finder' end
      where id = r.post_id;
    end if;
    if r.finder_id is not null then
      perform private.notify(
        r.finder_id, 'chat_closed',
        'The chat about ' || private.found_item_words(r.slug) || ' has closed',
        v_name || ' deleted their account, so the chat has closed.'
          || case when v_reopened then ' Your post is open for claims again.' else '' end,
        '/me/found/' || r.short_id
      );
    end if;
  end loop;

  -- Their own posts with an approved claimant are open chats too.
  select v_chats + count(*)::integer into v_chats
  from public.claims c join public.found_posts fp on fp.id = c.found_post_id
  where fp.finder_id = p_user_id and c.status = 'approved';

  return query select
    (select count(*)::integer from public.found_posts fp where fp.finder_id = p_user_id),
    (select count(*)::integer from public.lost_reports lr where lr.owner_id = p_user_id),
    (select count(*)::integer from public.claims c where c.claimant_id = p_user_id),
    v_chats;
end;
$$;

revoke all on function private.prepare_account_deletion(uuid) from public;
grant execute on function private.prepare_account_deletion(uuid) to service_role;

create function public.prepare_account_deletion(p_user_id uuid)
returns table (posts integer, lost_reports integer, claims integer, open_chats integer)
language sql
set search_path = ''
as $$ select * from private.prepare_account_deletion(p_user_id) $$;

revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

-- What the delete sheet warns about: open chats (approved claims either way).
create function private.my_open_chat_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.status = 'approved' and (select auth.uid()) in (c.claimant_id, fp.finder_id);
$$;

revoke all on function private.my_open_chat_count() from public;
grant execute on function private.my_open_chat_count() to authenticated;

create function public.my_open_chat_count()
returns integer
language sql
stable
set search_path = ''
as $$ select private.my_open_chat_count() $$;

revoke all on function public.my_open_chat_count() from public, anon;
grant execute on function public.my_open_chat_count() to authenticated;
