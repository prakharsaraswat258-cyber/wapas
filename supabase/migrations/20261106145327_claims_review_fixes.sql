-- Phase 05 review fixes.
-- 1. Deleting a post told nobody: claims vanished by cascade. A before-delete
--    trigger now tells each claimant with an open or approved claim.
-- 2. Only rejected and withdrawn claims use up an attempt (rule C1). A claim
--    declined because the item moved to a desk, was left where found or went to
--    someone else doesn't. The one-per-attempt rule now skips declined claims.
-- 3. Banned users can't read hidden questions (get_claim_question checks status).

-- 4. Inbox links may carry one simple query, e.g. /me?tab=claims.
alter table public.notifications
  drop constraint notifications_link_check,
  add constraint notifications_link_check check (link ~ '^/[A-Za-z0-9/_-]*(\?[a-z_]+=[a-z_]+)?$');

alter table public.claims drop constraint claims_one_per_attempt;
create unique index claims_one_per_attempt_idx on public.claims (found_post_id, claimant_id, attempt)
  where status <> 'declined';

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
  -- No finder account (a founder-seeded post): nobody can check a claim in the app.
  if v_post.finder_id is null or v_post.status <> 'with_finder' or v_post.closes_at <= now() then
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

  select fp.id, fp.finder_id, fp.status, fp.closes_at, fp.short_id, c.slug as category_slug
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
  -- the finder moved the item (or approved someone else) doesn't.
  select count(*) into v_attempts
  from public.claims c
  where c.found_post_id = v_post.id and c.claimant_id = v_uid and c.status <> 'declined';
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

create function private.found_posts_tell_claimants_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finder text := private.first_name_of(old.finder_id);
  v_slug text;
  r record;
begin
  select c.slug into v_slug from public.categories c where c.id = old.category_id;
  for r in
    select c.claimant_id from public.claims c
    where c.found_post_id = old.id and c.status in ('pending', 'follow_up_asked', 'approved')
  loop
    perform private.notify(
      r.claimant_id, 'claim_ended',
      'About the ' || private.item_noun(v_slug) || ' you claimed',
      coalesce(v_finder, 'The finder') || ' took this post down, so your claim has ended.'
        || coalesce(' If it''s yours, check ' || private.nearest_desk_name(old.block_id) || '.', ''),
      '/me?tab=claims'
    );
  end loop;
  return old;
end;
$$;

revoke all on function private.found_posts_tell_claimants_on_delete() from public;

create trigger found_posts_tell_claimants_on_delete
before delete on public.found_posts
for each row execute function private.found_posts_tell_claimants_on_delete();
