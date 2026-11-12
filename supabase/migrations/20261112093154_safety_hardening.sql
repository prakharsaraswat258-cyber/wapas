-- Phase 11 review fixes.
-- 1. A ban (A4) also takes the banned person's open posts off every page and
--    ends the claims and chats on them, so nobody keeps answering a finder who
--    can't sign in.
-- 2. Claims waiting on a hidden post don't count toward the claimant's C2
--    limit (they wait for the founder, through no fault of the claimant).
-- 3. Account deletion (P3) only closes chats that are really open (approved,
--    no handover yet): finders of past returns aren't told "the chat has
--    closed". The approved claim is ended in the same transaction, so the data
--    stays consistent even if deleting the auth user then fails. A hidden post
--    the person was the approved owner of comes back open, not "claimed".
-- 4. Reports are limited to 10 an hour per person, so one account can't flood
--    the founder's inbox (and Gmail's daily cap).

-- ---------------------------------------------------------------------------
-- 1. Ban.
-- ---------------------------------------------------------------------------
create or replace function private.ban_user(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  r record;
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

  -- Claims and chats on their posts end, with the claimant told where to look.
  for r in
    select c.id, c.claimant_id, c.status, fp.id as post_id, fp.status as post_status, fp.closes_at,
           fp.short_id, fp.block_id, cat.slug
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    join public.categories cat on cat.id = fp.category_id
    where fp.finder_id = p_user_id
      and fp.status in ('with_finder', 'at_desk', 'left_in_place', 'claimed')
      and (
        c.status in ('pending', 'follow_up_asked')
        or (c.status = 'approved' and not exists (select 1 from public.returns rt where rt.claim_id = c.id))
      )
    order by c.id
    for update of c, fp
  loop
    update public.claims
    set status = 'declined', decided_at = now(), decision_note = 'This claim has ended.'
    where id = r.id;
    -- An approved claim with no handover: the post isn't "claimed" any more, so
    -- unhiding it later brings it back open, not claimed by nobody.
    if r.status = 'approved' and r.post_status = 'claimed' then
      update public.found_posts
      set status = case when r.closes_at <= now() then 'unclaimed_closed' else 'with_finder' end
      where id = r.post_id;
    end if;
    perform private.notify(
      r.claimant_id, 'claim_ended',
      'About the ' || private.item_noun(r.slug) || ' you claimed',
      'This claim has ended.'
        || coalesce(' If it''s yours, check ' || private.nearest_desk_name(r.block_id) || '.', ''),
      '/item/' || r.short_id || '/claim'
    );
  end loop;

  -- Their open posts leave every page (the founder can unhide any of them).
  perform private.hide_post(fp.id, jsonb_build_object('by', 'founder', 'why', 'finder banned'))
  from public.found_posts fp
  where fp.finder_id = p_user_id
    and fp.status in ('with_finder', 'at_desk', 'left_in_place', 'claimed');

  insert into public.activity_log (actor_id, action, target_type, target_id, meta)
  values (null, 'user_banned', 'profile', p_user_id::text, jsonb_build_object('reason', p_reason, 'by', 'founder'));
end;
$$;

revoke all on function private.ban_user(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- 2. C2 doesn't count claims waiting on a hidden post. Same as phase 11's
-- submit_claim otherwise.
-- ---------------------------------------------------------------------------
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

  -- Claims waiting on a hidden post (A2) aren't counted as open.
  select
    count(*) filter (where c.status in ('pending', 'follow_up_asked') and fp.status <> 'hidden'),
    count(*) filter (where c.status = 'rejected' and c.decided_at > now() - interval '30 days')
  into v_open, v_rejected
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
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
-- 3. Account deletion: only chats that are really open.
-- ---------------------------------------------------------------------------
create or replace function private.prepare_account_deletion(p_user_id uuid)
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
  -- Chats where they're the approved owner and nothing has been handed over yet.
  for r in
    select c.id, fp.id as post_id, fp.finder_id, fp.status as post_status, fp.status_before_hidden,
           fp.short_id, fp.closes_at, cat.slug
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    join public.categories cat on cat.id = fp.category_id
    where c.claimant_id = p_user_id and c.status = 'approved'
      and not exists (select 1 from public.returns rt where rt.claim_id = c.id)
    order by fp.id
    for update of c, fp
  loop
    v_chats := v_chats + 1;
    v_closing := r.closes_at <= now();
    v_reopened := false;
    -- Ended here, so nothing is left half-done if the rest of the deletion fails.
    update public.claims
    set status = 'declined', decided_at = now(), decision_note = 'This chat has closed, so the claim has ended.'
    where id = r.id;
    if r.post_status = 'claimed' then
      v_reopened := not v_closing;
      update public.found_posts
      set status = case when v_closing then 'unclaimed_closed' else 'with_finder' end
      where id = r.post_id;
    elsif r.post_status = 'hidden' and r.status_before_hidden = 'claimed' then
      -- Comes back open (not "claimed" with nobody) if the founder unhides it.
      update public.found_posts
      set status_before_hidden = case when v_closing then 'unclaimed_closed' else 'with_finder' end
      where id = r.post_id;
    end if;
    if r.finder_id is not null and r.post_status <> 'hidden' then
      perform private.notify(
        r.finder_id, 'chat_closed',
        'The chat about ' || private.found_item_words(r.slug) || ' has closed',
        v_name || ' deleted their account, so the chat has closed.'
          || case when v_reopened then ' Your post is open for claims again.' else '' end,
        '/me/found/' || r.short_id
      );
    end if;
  end loop;

  -- Their own posts with an approved claimant and no handover yet are open chats too.
  select v_chats + count(*)::integer into v_chats
  from public.claims c join public.found_posts fp on fp.id = c.found_post_id
  where fp.finder_id = p_user_id and c.status = 'approved'
    and not exists (select 1 from public.returns rt where rt.claim_id = c.id);

  return query select
    (select count(*)::integer from public.found_posts fp where fp.finder_id = p_user_id),
    (select count(*)::integer from public.lost_reports lr where lr.owner_id = p_user_id),
    (select count(*)::integer from public.claims c where c.claimant_id = p_user_id),
    v_chats;
end;
$$;

revoke all on function private.prepare_account_deletion(uuid) from public;
grant execute on function private.prepare_account_deletion(uuid) to service_role;

create or replace function private.my_open_chat_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.status = 'approved'
    and (select auth.uid()) in (c.claimant_id, fp.finder_id)
    and not exists (select 1 from public.returns rt where rt.claim_id = c.id);
$$;

-- ---------------------------------------------------------------------------
-- 4. At most 10 reports an hour per person.
-- ---------------------------------------------------------------------------
create function private.reports_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.reports r
    where r.reporter_id = new.reporter_id and r.created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'You''ve sent a lot of reports in the last hour. Try again later.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.reports_rate_limit() from public;

create trigger reports_rate_limit
  before insert on public.reports
  for each row execute function private.reports_rate_limit();
