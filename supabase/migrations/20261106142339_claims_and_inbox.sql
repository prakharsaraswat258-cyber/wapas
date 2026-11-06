-- Phase 05: claims and the in-app inbox (rules C1-C3, C7, PO2, P1, N1;
-- permissions table in docs/blueprint/06-rules.md).
--
-- * claims: an answer to the finder's hidden question. Claimants read their
--   own; the finder reads every claim on their posts; nobody else reads any.
-- * notifications: the inbox. Users read their own and may set read_at only.
-- * Nobody writes either table directly. Every state change (submit, approve,
--   reject, ask / answer the follow-up, withdraw) runs in a security definer
--   function in the unexposed private schema, which checks auth.uid() itself.
--   Thin security invoker wrappers in public are what the API calls.
-- * When a post stops being "with the finder" (approved, left at a desk, left
--   where found, closed, hidden), a trigger declines its open claims with a
--   polite note and tells each claimant.
-- * Approved claimants may read the ID-card photo (signed URL, storage policy).

-- ---------------------------------------------------------------------------
-- profiles: the 7-day claim pause (rule C2). Server-only (no update grant).
-- ---------------------------------------------------------------------------
alter table public.profiles add column claims_paused_until timestamptz null;

comment on column public.profiles.claims_paused_until is
  'Set by submit_claim when a claim limit is reached (rule C2). Users can read it, never change it.';

-- ---------------------------------------------------------------------------
-- claims
-- ---------------------------------------------------------------------------
create table public.claims (
  id uuid primary key default gen_random_uuid(),
  found_post_id uuid not null references public.found_posts (id) on delete cascade,
  claimant_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null check (answer = btrim(answer) and char_length(answer) between 1 and 120),
  note text null check (note is null or (note = btrim(note) and char_length(note) between 1 and 200)),
  follow_up_question text null
    check (follow_up_question is null or (follow_up_question = btrim(follow_up_question) and char_length(follow_up_question) between 1 and 120)),
  follow_up_answer text null
    check (follow_up_answer is null or (follow_up_answer = btrim(follow_up_answer) and char_length(follow_up_answer) between 1 and 120)),
  -- Filled in phase 09 (the "written before they saw your photo" tag); the foreign key arrives with lost_reports.
  lost_report_id uuid null,
  status text not null default 'pending' check (status in (
    'pending', 'follow_up_asked', 'approved', 'rejected', 'declined', 'withdrawn', 'lapsed'
  )),
  attempt smallint not null check (attempt in (1, 2)),
  -- What the claimant is told when the claim is rejected or declined (same text as the inbox).
  decision_note text null,
  created_at timestamptz not null default now(),
  decided_at timestamptz null,
  constraint claims_one_per_attempt unique (found_post_id, claimant_id, attempt),
  constraint claims_follow_up_order check (follow_up_answer is null or follow_up_question is not null)
);

comment on table public.claims is
  'Claims on found posts (rule C1). Written only by the claim functions; read by the claimant and the post''s finder.';

-- One live claim per person per item, and one approved claim per item.
create unique index claims_one_active_idx on public.claims (found_post_id, claimant_id)
  where status in ('pending', 'follow_up_asked', 'approved');
create unique index claims_one_approved_idx on public.claims (found_post_id) where status = 'approved';
create index claims_claimant_id_status_idx on public.claims (claimant_id, status);
create index claims_found_post_id_idx on public.claims (found_post_id);

alter table public.claims enable row level security;
revoke all on table public.claims from anon, authenticated;
grant select on table public.claims to authenticated;
grant all on table public.claims to service_role;

create policy "Claimants read their own claims"
on public.claims for select
to authenticated
using (claimant_id = (select auth.uid()));

create policy "Finders read claims on their posts"
on public.claims for select
to authenticated
using (
  exists (
    select 1 from public.found_posts fp
    where fp.id = found_post_id and fp.finder_id = (select auth.uid())
  )
);

-- ---------------------------------------------------------------------------
-- notifications (the inbox, rule N1). pushed_at / emailed_at: phase 08.
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type ~ '^[a-z_]+$'),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 400),
  -- An in-app path, never another site.
  link text not null check (link ~ '^/[A-Za-z0-9/_-]*$'),
  created_at timestamptz not null default now(),
  read_at timestamptz null,
  pushed_at timestamptz null,
  emailed_at timestamptz null
);

comment on table public.notifications is
  'In-app inbox. Inserted only by server functions; users read their own and set read_at.';

create index notifications_user_id_created_at_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on table public.notifications from anon, authenticated;
grant select, update (read_at) on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

create policy "Users read their own notifications"
on public.notifications for select
to authenticated
using (user_id = (select auth.uid()));

create policy "Users mark their own notifications read"
on public.notifications for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------

-- The word for the item in alert titles: "Someone claimed your bottle".
create function private.item_noun(p_slug text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_slug
    when 'water-bottle' then 'bottle'
    when 'earphones' then 'earphones'
    when 'phone' then 'phone'
    when 'id-card' then 'ID card'
    when 'bag' then 'bag'
    else 'find'
  end;
$$;

-- The one desk to name for a block: a listed desk in the block, else in the
-- first neighbour (in neighbour order) that has one. Same rule as nearestDesk
-- in lib/desks.ts.
create function private.nearest_desk_name(p_block_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select x.name from (
    select 0::bigint as ord, d.name
    from public.desks d
    where d.block_id = p_block_id and d.active and d.permission_noted_on is not null
    union all
    select n.ord, d.name
    from public.blocks b
    cross join lateral unnest(b.neighbour_slugs) with ordinality as n (slug, ord)
    join public.blocks nb on nb.slug = n.slug and nb.active
    join public.desks d on d.block_id = nb.id and d.active and d.permission_noted_on is not null
    where b.id = p_block_id
  ) x
  order by x.ord, x.name
  limit 1;
$$;

create function private.first_name_of(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.first_name, 'Someone') from public.profiles p where p.id = p_user_id;
$$;

create function private.notify(p_user_id uuid, p_type text, p_title text, p_body text, p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, type, title, body, link)
  values (p_user_id, p_type, p_title, p_body, p_link);
$$;

create function private.log_activity(p_actor uuid, p_action text, p_post_id uuid, p_meta jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (p_actor, p_action, 'found_post', p_post_id::text, p_meta);
$$;

revoke all on function private.item_noun(text) from public;
revoke all on function private.nearest_desk_name(uuid) from public;
revoke all on function private.first_name_of(uuid) from public;
revoke all on function private.notify(uuid, text, text, text, text) from public;
revoke all on function private.log_activity(uuid, text, uuid, jsonb) from public;

-- ---------------------------------------------------------------------------
-- What a signed-in user may see before claiming: the hidden question only
-- (never the answer), or "ID card" mode, and the finder's first name (P1).
-- is_own = the caller posted it (no claim button). No rows = can't be claimed.
-- ---------------------------------------------------------------------------
create function private.get_claim_question(p_short_id text)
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

  select fp.finder_id, fp.status, fp.closes_at, fp.hidden_question, c.slug = 'id-card' as is_id_card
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
  if v_post.status <> 'with_finder' or v_post.closes_at <= now() then
    return;
  end if;

  return query select
    false,
    v_post.is_id_card,
    case when v_post.is_id_card then null else v_post.hidden_question end,
    private.first_name_of(v_post.finder_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_claim (rules C1, C2, C7, PO2). Returns the outcome instead of raising
-- for the limit, so the 7-day pause and the log row are kept.
--   outcome 'sent'   -> claim_id
--   outcome 'paused' -> already paused until paused_until
--   outcome 'limit'  -> limit reached now, paused until paused_until
-- Other refusals raise check_violation with a message the app shows as it is.
-- ---------------------------------------------------------------------------
create function private.submit_claim(p_short_id text, p_answer text, p_note text)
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

  select fp.id, fp.finder_id, fp.status, fp.closes_at, fp.short_id, c.slug as category_slug
  into v_post
  from public.found_posts fp
  join public.categories c on c.id = fp.category_id
  where fp.short_id = p_short_id
  for update of fp;
  if not found or v_post.status = 'hidden' then
    raise exception 'That item isn''t here any more.' using errcode = 'no_data_found';
  end if;
  if v_post.finder_id = v_uid then
    raise exception 'This is your own post.' using errcode = 'check_violation';
  end if;
  -- Rule C7: at a desk the desk decides; left where found has nobody to decide.
  if v_post.status <> 'with_finder' or v_post.closes_at <= now() then
    raise exception 'This item can''t be claimed here any more.' using errcode = 'check_violation';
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
  select count(*) into v_attempts
  from public.claims c
  where c.found_post_id = v_post.id and c.claimant_id = v_uid;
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
    -- For the founder (the alert email arrives in phase 11).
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
-- Finder decisions. Each locks the post first, then re-reads the claim, so two
-- decisions at once can't both win.
-- ---------------------------------------------------------------------------

-- The claim and its post, locked, for the post's finder. Raises when the
-- caller isn't the finder (same message as a missing claim: reveals nothing).
create function private.lock_claim_for_finder(p_claim_id uuid)
returns table (
  claim_id uuid, claimant_id uuid, claim_status text, attempt smallint, follow_up_question text,
  post_id uuid, post_status text, short_id text, block_id uuid, category_slug text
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
    raise exception 'Sign in again to decide.' using errcode = 'insufficient_privilege';
  end if;
  select c.found_post_id into v_post_id from public.claims c where c.id = p_claim_id;
  if v_post_id is null then
    raise exception 'That claim isn''t here any more.' using errcode = 'no_data_found';
  end if;
  perform 1 from public.found_posts fp where fp.id = v_post_id and fp.finder_id = v_uid for update;
  if not found then
    raise exception 'That claim isn''t here any more.' using errcode = 'no_data_found';
  end if;

  return query
  select c.id, c.claimant_id, c.status, c.attempt, c.follow_up_question,
         fp.id, fp.status, fp.short_id, fp.block_id, cat.slug
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where c.id = p_claim_id
  for update of c;
end;
$$;

create function private.approve_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_finder text;
begin
  select * into v from private.lock_claim_for_finder(p_claim_id);
  if v.claim_status not in ('pending', 'follow_up_asked') then
    raise exception 'This claim has already been decided.' using errcode = 'check_violation';
  end if;
  if v.post_status <> 'with_finder' then
    raise exception 'This item isn''t with you any more.' using errcode = 'check_violation';
  end if;

  update public.claims set status = 'approved', decided_at = now() where id = v.claim_id;
  -- The status trigger declines every other open claim with a polite note (rule C3).
  update public.found_posts set status = 'claimed' where id = v.post_id;

  v_finder := private.first_name_of(v_uid);
  perform private.notify(
    v.claimant_id,
    'claim_approved',
    v_finder || ' says it''s yours',
    'Your claim for the ' || private.item_noun(v.category_slug) || ' was accepted. Next, agree where to meet.',
    '/item/' || v.short_id || '/claim'
  );
  perform private.log_activity(v_uid, 'claim_approved', v.post_id, jsonb_build_object('claim_id', v.claim_id));
end;
$$;

create function private.reject_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_finder text;
  v_desk text;
  v_note text;
begin
  select * into v from private.lock_claim_for_finder(p_claim_id);
  if v.claim_status not in ('pending', 'follow_up_asked') then
    raise exception 'This claim has already been decided.' using errcode = 'check_violation';
  end if;
  if v.post_status <> 'with_finder' then
    raise exception 'This item isn''t with you any more.' using errcode = 'check_violation';
  end if;

  v_finder := private.first_name_of(v_uid);
  v_desk := private.nearest_desk_name(v.block_id);
  v_note := v_finder || ' doesn''t think this one is yours.';
  if v.attempt = 1 then
    v_note := v_note || ' If you''re sure, you can try once more with a different detail'
      || coalesce(', or check ' || v_desk, '') || '.';
  elsif v_desk is not null then
    v_note := v_note || ' If you''re sure, check ' || v_desk || '.';
  end if;

  update public.claims
  set status = 'rejected', decided_at = now(), decision_note = v_note
  where id = v.claim_id;

  perform private.notify(
    v.claimant_id, 'claim_rejected',
    'About the ' || private.item_noun(v.category_slug) || ' you claimed',
    v_note,
    '/item/' || v.short_id || '/claim'
  );
  perform private.log_activity(v_uid, 'claim_rejected', v.post_id, jsonb_build_object('claim_id', v.claim_id));
end;
$$;

create function private.ask_follow_up(p_claim_id uuid, p_question text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_question text := nullif(btrim(coalesce(p_question, '')), '');
  v_finder text;
begin
  select * into v from private.lock_claim_for_finder(p_claim_id);
  if v.claim_status <> 'pending' or v.post_status <> 'with_finder' then
    raise exception 'This claim has already been decided.' using errcode = 'check_violation';
  end if;
  if v.follow_up_question is not null then
    raise exception 'You''ve already asked one follow-up.' using errcode = 'check_violation';
  end if;
  if v_question is null then
    raise exception 'Type your question.' using errcode = 'check_violation';
  end if;
  if char_length(v_question) > 120 then
    raise exception 'Keep the question under 120 characters.' using errcode = 'check_violation';
  end if;

  update public.claims
  set status = 'follow_up_asked', follow_up_question = v_question
  where id = v.claim_id;

  v_finder := private.first_name_of(v_uid);
  perform private.notify(
    v.claimant_id, 'follow_up_asked',
    v_finder || ' asked you one more question',
    'Answer it so ' || v_finder || ' can decide.',
    '/item/' || v.short_id || '/claim'
  );
  perform private.log_activity(v_uid, 'claim_follow_up_asked', v.post_id, jsonb_build_object('claim_id', v.claim_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Claimant actions
-- ---------------------------------------------------------------------------
create function private.answer_follow_up(p_claim_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
begin
  if v_uid is null or not private.is_active_member() then
    raise exception 'Sign in again to answer.' using errcode = 'insufficient_privilege';
  end if;
  select c.id, c.status, c.follow_up_answer, fp.id as post_id, fp.finder_id, fp.short_id
  into v
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.id = p_claim_id and c.claimant_id = v_uid
  for update of c;
  if not found then
    raise exception 'That claim isn''t here any more.' using errcode = 'no_data_found';
  end if;
  if v.status <> 'follow_up_asked' or v.follow_up_answer is not null then
    raise exception 'There''s no question waiting for you.' using errcode = 'check_violation';
  end if;
  if v_answer is null then
    raise exception 'Type your answer.' using errcode = 'check_violation';
  end if;
  if char_length(v_answer) > 120 then
    raise exception 'Keep your answer under 120 characters.' using errcode = 'check_violation';
  end if;

  -- Back to the finder to decide.
  update public.claims set status = 'pending', follow_up_answer = v_answer where id = v.id;

  perform private.notify(
    v.finder_id, 'follow_up_answered',
    private.first_name_of(v_uid) || ' answered your follow-up',
    'See if it matches, then decide.',
    '/me/found/' || v.short_id
  );
  perform private.log_activity(v_uid, 'claim_follow_up_answered', v.post_id, jsonb_build_object('claim_id', v.id));
end;
$$;

create function private.withdraw_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'Sign in again to withdraw.' using errcode = 'insufficient_privilege';
  end if;
  select c.id, c.status, c.found_post_id into v
  from public.claims c
  where c.id = p_claim_id and c.claimant_id = v_uid
  for update;
  if not found then
    raise exception 'That claim isn''t here any more.' using errcode = 'no_data_found';
  end if;
  if v.status not in ('pending', 'follow_up_asked') then
    raise exception 'This claim has already been decided.' using errcode = 'check_violation';
  end if;
  update public.claims set status = 'withdrawn', decided_at = now() where id = v.id;
  perform private.log_activity(v_uid, 'claim_withdrawn', v.found_post_id, jsonb_build_object('claim_id', v.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads that join across people (first names only, rule P1)
-- ---------------------------------------------------------------------------

-- The caller's own claims with the public side of each post. Private (ID-card)
-- photo paths come back only once the claim is approved (rule PO2).
create function private.get_my_claims(p_short_id text)
returns table (
  id uuid, found_post_id uuid, short_id text, category_id uuid, block_id uuid, room_spot text,
  post_status text, desk_id uuid, closes_at timestamptz, photo_path text, thumb_path text, photo_is_private boolean,
  answer text, note text, follow_up_question text, follow_up_answer text, status text, attempt smallint,
  decision_note text, created_at timestamptz, decided_at timestamptz, finder_first_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.found_post_id, fp.short_id, fp.category_id, fp.block_id, fp.room_spot,
    fp.status, fp.desk_id, fp.closes_at,
    case when fp.photo_is_private and c.status <> 'approved' then null else fp.photo_path end,
    case when fp.photo_is_private and c.status <> 'approved' then null else fp.thumb_path end,
    fp.photo_is_private,
    c.answer, c.note, c.follow_up_question, c.follow_up_answer, c.status, c.attempt,
    c.decision_note, c.created_at, c.decided_at,
    private.first_name_of(fp.finder_id)
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.claimant_id = (select auth.uid())
    and fp.status <> 'hidden'
    and (p_short_id is null or fp.short_id = p_short_id)
  order by c.created_at desc
  limit 100;
$$;

-- Every claim on one of the caller's posts, with the claimant's first name.
-- Empty for anyone but the finder.
create function private.get_post_claims(p_post_id uuid)
returns table (
  id uuid, claimant_first_name text, answer text, note text, follow_up_question text, follow_up_answer text,
  status text, attempt smallint, created_at timestamptz, decided_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, private.first_name_of(c.claimant_id), c.answer, c.note, c.follow_up_question, c.follow_up_answer,
    c.status, c.attempt, c.created_at, c.decided_at
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.found_post_id = p_post_id and fp.finder_id = (select auth.uid())
  order by c.created_at;
$$;

-- ---------------------------------------------------------------------------
-- A post leaving "with the finder" ends its open claims (rules C3, C7).
-- ---------------------------------------------------------------------------
create function private.found_posts_decline_open_claims()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finder text := private.first_name_of(new.finder_id);
  v_slug text;
  v_block text;
  v_desk text;
  v_note text;
  r record;
begin
  select c.slug into v_slug from public.categories c where c.id = new.category_id;
  select b.name into v_block from public.blocks b where b.id = new.block_id;

  v_note := case new.status
    when 'claimed' then
      'Someone else answered the finder''s question.'
      || coalesce(' If you think it''s yours, check ' || private.nearest_desk_name(new.block_id) || '.', '')
    when 'at_desk' then
      v_finder || ' left it at '
      || coalesce((select d.name from public.desks d where d.id = new.desk_id), 'a desk in ' || v_block)
      || '. Bring your ID, and the desk will check it''s yours.'
    when 'left_in_place' then
      v_finder || ' left it where it was found, in ' || v_block
      || coalesce(', ' || new.room_spot, '') || '. It may have moved.'
    else
      v_finder || ' closed this post, so your claim has ended.'
      || coalesce(' If it''s yours, check ' || private.nearest_desk_name(new.block_id) || '.', '')
  end;

  for r in
    select c.id, c.claimant_id from public.claims c
    where c.found_post_id = new.id and c.status in ('pending', 'follow_up_asked')
    for update
  loop
    update public.claims
    set status = 'declined', decided_at = now(), decision_note = v_note
    where id = r.id;
    perform private.notify(
      r.claimant_id, 'claim_declined',
      'About the ' || private.item_noun(v_slug) || ' you claimed',
      v_note,
      '/item/' || new.short_id || '/claim'
    );
  end loop;
  return null;
end;
$$;

create trigger found_posts_decline_open_claims
after update of status on public.found_posts
for each row
when (old.status = 'with_finder' and new.status <> 'with_finder')
execute function private.found_posts_decline_open_claims();

-- ---------------------------------------------------------------------------
-- Storage: the approved claimant may read the ID-card photo (signed URL).
-- ---------------------------------------------------------------------------
create function private.is_approved_claimant_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    where c.claimant_id = (select auth.uid())
      and c.status = 'approved'
      and fp.photo_is_private
      and p_name in (fp.photo_path, fp.thumb_path)
  );
$$;

create policy "Approved claimants read the ID-card photo"
on storage.objects for select
to authenticated
using (bucket_id = 'found-photos-private' and private.is_approved_claimant_photo(name));

-- ---------------------------------------------------------------------------
-- Execute grants on the private functions, then the public wrappers the API calls.
-- ---------------------------------------------------------------------------
revoke all on function private.get_claim_question(text) from public;
revoke all on function private.submit_claim(text, text, text) from public;
revoke all on function private.lock_claim_for_finder(uuid) from public;
revoke all on function private.approve_claim(uuid) from public;
revoke all on function private.reject_claim(uuid) from public;
revoke all on function private.ask_follow_up(uuid, text) from public;
revoke all on function private.answer_follow_up(uuid, text) from public;
revoke all on function private.withdraw_claim(uuid) from public;
revoke all on function private.get_my_claims(text) from public;
revoke all on function private.get_post_claims(uuid) from public;
revoke all on function private.found_posts_decline_open_claims() from public;
revoke all on function private.is_approved_claimant_photo(text) from public;

grant execute on function private.get_claim_question(text) to authenticated;
grant execute on function private.submit_claim(text, text, text) to authenticated;
grant execute on function private.approve_claim(uuid) to authenticated;
grant execute on function private.reject_claim(uuid) to authenticated;
grant execute on function private.ask_follow_up(uuid, text) to authenticated;
grant execute on function private.answer_follow_up(uuid, text) to authenticated;
grant execute on function private.withdraw_claim(uuid) to authenticated;
grant execute on function private.get_my_claims(text) to authenticated;
grant execute on function private.get_post_claims(uuid) to authenticated;
grant execute on function private.is_approved_claimant_photo(text) to authenticated;

create function public.get_claim_question(p_short_id text)
returns table (is_own boolean, is_id_card boolean, question text, finder_first_name text)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_claim_question(p_short_id) $$;

create function public.submit_claim(p_short_id text, p_answer text, p_note text)
returns table (claim_id uuid, outcome text, paused_until timestamptz)
language sql security invoker set search_path = ''
as $$ select * from private.submit_claim(p_short_id, p_answer, p_note) $$;

create function public.approve_claim(p_claim_id uuid)
returns void
language sql security invoker set search_path = ''
as $$ select private.approve_claim(p_claim_id) $$;

create function public.reject_claim(p_claim_id uuid)
returns void
language sql security invoker set search_path = ''
as $$ select private.reject_claim(p_claim_id) $$;

create function public.ask_follow_up(p_claim_id uuid, p_question text)
returns void
language sql security invoker set search_path = ''
as $$ select private.ask_follow_up(p_claim_id, p_question) $$;

create function public.answer_follow_up(p_claim_id uuid, p_answer text)
returns void
language sql security invoker set search_path = ''
as $$ select private.answer_follow_up(p_claim_id, p_answer) $$;

create function public.withdraw_claim(p_claim_id uuid)
returns void
language sql security invoker set search_path = ''
as $$ select private.withdraw_claim(p_claim_id) $$;

create function public.get_my_claims(p_short_id text default null)
returns table (
  id uuid, found_post_id uuid, short_id text, category_id uuid, block_id uuid, room_spot text,
  post_status text, desk_id uuid, closes_at timestamptz, photo_path text, thumb_path text, photo_is_private boolean,
  answer text, note text, follow_up_question text, follow_up_answer text, status text, attempt smallint,
  decision_note text, created_at timestamptz, decided_at timestamptz, finder_first_name text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_my_claims(p_short_id) $$;

create function public.get_post_claims(p_post_id uuid)
returns table (
  id uuid, claimant_first_name text, answer text, note text, follow_up_question text, follow_up_answer text,
  status text, attempt smallint, created_at timestamptz, decided_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_post_claims(p_post_id) $$;

revoke all on function public.get_claim_question(text) from public, anon;
revoke all on function public.submit_claim(text, text, text) from public, anon;
revoke all on function public.approve_claim(uuid) from public, anon;
revoke all on function public.reject_claim(uuid) from public, anon;
revoke all on function public.ask_follow_up(uuid, text) from public, anon;
revoke all on function public.answer_follow_up(uuid, text) from public, anon;
revoke all on function public.withdraw_claim(uuid) from public, anon;
revoke all on function public.get_my_claims(text) from public, anon;
revoke all on function public.get_post_claims(uuid) from public, anon;

grant execute on function public.get_claim_question(text) to authenticated;
grant execute on function public.submit_claim(text, text, text) to authenticated;
grant execute on function public.approve_claim(uuid) to authenticated;
grant execute on function public.reject_claim(uuid) to authenticated;
grant execute on function public.ask_follow_up(uuid, text) to authenticated;
grant execute on function public.answer_follow_up(uuid, text) to authenticated;
grant execute on function public.withdraw_claim(uuid) to authenticated;
grant execute on function public.get_my_claims(text) to authenticated;
grant execute on function public.get_post_claims(uuid) to authenticated;
