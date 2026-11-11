-- Phase 10 review fixes.
-- 1. Each tick action now re-checks its time limit against p_now under the
--    lock, not only its stamp or status. A tick applies actions one at a time,
--    so a person can act between the tick loading a row and applying it: a
--    report kept for 30 more days must not then expire, and a post whose finder
--    just answered the old claim must not be tagged "not responding" because a
--    newer claim is still pending. (Same limits as lib/rules/time.ts.)
-- 2. C4b's note no longer says "for a week" to people who claimed minutes ago.
-- 3. The 72-hour note to the claimant says "item" rather than "find".
-- 4. C5: an approval that lapses after the post's 60 days are up closes the
--    post instead of reopening it for a moment.

-- C4: reminders only once the claim has really waited 24 / 72 hours.
create or replace function private.tick_claim_remind(p_claim_id uuid, p_hours integer, p_now timestamptz)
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
    and coalesce(c.follow_up_answered_at, c.created_at) <= p_now - make_interval(hours => p_hours)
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
      'We''ve reminded ' || v_finder || ' about your claim for the ' || private.owner_item_noun(v.slug) || '.',
      '/item/' || v.short_id || '/claim'
    );
  end if;
  return true;
end;
$$;

-- C4b: only when at least one pending claim has really waited 7 days.
create or replace function private.tick_finder_silent(p_post_id uuid, p_now timestamptz)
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
  if not exists (
    select 1 from public.claims c
    where c.found_post_id = v.id and c.status = 'pending'
      and coalesce(c.follow_up_answered_at, c.created_at) <= p_now - interval '7 days'
  ) then
    return false;
  end if;

  v_note := private.first_name_of(v.finder_id)
    || ' hasn''t been replying to claims, so yours has timed out. If it''s yours, check the desks in '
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

-- C5: 72 hours / 7 days after approval, re-checked; a lapse after the post's
-- time is up closes it.
create or replace function private.tick_approval(p_claim_id uuid, p_lapse boolean, p_now timestamptz)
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
  v_closing boolean;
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
  where c.id = p_claim_id and c.status = 'approved' and c.approved_at is not null
    and (
      (p_lapse and c.approved_at <= p_now - interval '7 days')
      or (not p_lapse and c.collect_reminded_at is null and c.approved_at <= p_now - interval '72 hours')
    )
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

  select fp.closes_at <= p_now into v_closing from public.found_posts fp where fp.id = v.post_id;

  update public.claims
  set status = 'lapsed', decided_at = p_now,
      decision_note = 'The handover didn''t happen within 7 days, so this claim has ended.'
        || case when v_closing then '' else ' If it''s still yours, you can claim it again.' end
  where id = p_claim_id;
  update public.found_posts
  set status = case when v_closing then 'unclaimed_closed' else 'with_finder' end
  where id = v.post_id;

  perform private.notify(
    v.claimant_id, 'approval_lapsed',
    'About the ' || v_noun || ' you claimed',
    'The handover didn''t happen within 7 days, so this claim has ended.'
      || case when v_closing then '' else ' If it''s still yours, you can claim it again.' end,
    '/item/' || v.short_id || '/claim'
  );
  perform private.notify(
    v.finder_id, 'approval_lapsed',
    'The claim on ' || private.found_item_words(v.slug) || ' has ended',
    case when v_closing
      then 'It wasn''t collected within 7 days, and the post''s time is up, so it has closed. Thanks for posting it.'
      else 'It wasn''t collected within 7 days, so your post is open for claims again.' end,
    '/me/found/' || v.short_id
  );
  perform private.log_activity(null, 'approval_lapsed', v.post_id, jsonb_build_object('claim_id', p_claim_id, 'closed', v_closing));
  return true;
end;
$$;

-- RT3: re-check the 7 days too.
create or replace function private.tick_return_unconfirmed(p_return_id uuid, p_now timestamptz)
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
    and rt.marked_at <= p_now - interval '7 days'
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

-- L7: remind only from 5 days before expiry; expire only once expires_at has passed.
create or replace function private.tick_lost_report(p_report_id uuid, p_expire boolean, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select lr.id, lr.owner_id, lr.reminded_at, lr.expires_at, cat.slug
  into v
  from public.lost_reports lr
  join public.categories cat on cat.id = lr.category_id
  where lr.id = p_report_id and lr.status = 'open'
  for update of lr skip locked;
  if not found then
    return false;
  end if;

  if p_expire then
    if v.expires_at > p_now then
      return false;
    end if;
    update public.lost_reports set status = 'expired', closed_at = p_now where id = v.id;
    insert into public.activity_log (actor_id, action, target_type, target_id)
    values (null, 'lost_report_expired', 'lost_report', v.id::text);
    return true;
  end if;

  if v.reminded_at is not null or v.expires_at - interval '5 days' > p_now then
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

-- E1 day 7 / 30: re-check the post's age.
create or replace function private.tick_post_nudge(p_post_id uuid, p_day integer, p_now timestamptz)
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
    and fp.created_at <= p_now - make_interval(days => p_day)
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
