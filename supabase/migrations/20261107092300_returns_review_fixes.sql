-- Phase 07 review fixes.
-- 1. R5 (fake return): the founder now marks a return removed instead of
--    deleting it. A removed return stops counting publicly and towards badges,
--    but stays in R3's 30-day pair check, and confirm_return answers "already"
--    for it, so the pair can't just confirm it again.
-- 2. Badges count only returns that earned points. Friends trading fake
--    returns earn 0 points after the first (R3); without this they could still
--    farm the 5/10/25 badges in an afternoon.
-- 3. Confirming after a "Not yet" closes the open founder alert for that post,
--    so the founder isn't asked to sort out a return that already happened.
-- 4. A banned finder earns no points or badge (the return still counts: the
--    owner did get it back).
-- 5. Deleting an account (P3) leaves its returns as an anonymous count: both
--    people's ids and the thank-you text are cleared.

alter table public.returns add column removed_at timestamptz null;

comment on column public.returns.removed_at is
  'Set by the founder when a return is found to be fake (R5, docs/runbook.md). Not counted, not a badge; still blocks points for the pair (R3).';

create or replace function private.return_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.returns
  where owner_confirmed_at is not null and removed_at is null;
$$;

create or replace function private.confirm_return(p_claim_id uuid)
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
  v_finder_active boolean;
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
  select p.status = 'active' into v_finder_active from public.profiles p where p.id = v.finder_id;

  -- R3: only the first return between the same two people (either way round)
  -- in 30 days earns points. Removed (fake) returns still count here.
  if not coalesce(v_finder_active, false) or exists (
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

  -- A "Not yet" earlier: it's sorted now.
  update public.founder_alerts
  set resolved_at = now()
  where kind = 'return_disputed' and found_post_id = v.post_id and resolved_at is null;

  if v_points > 0 then
    update public.profiles set points = points + v_points where id = v.finder_id;

    -- R2: a badge at 1, 5, 10 and 25 returns that earned points.
    select count(*) into v_count
    from public.returns x
    where x.finder_id = v.finder_id
      and x.owner_confirmed_at is not null
      and x.removed_at is null
      and x.points_given > 0;
    if v_count in (1, 5, 10, 25) then
      insert into public.badges (person_id, level) values (v.finder_id, v_count::smallint)
      on conflict do nothing;
      get diagnostics v_inserted = row_count;
      if v_inserted > 0 then
        v_badge := v_count::smallint;
        update public.returns set badge_level = v_badge where id = v_return_id;
      end if;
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

-- P3: an account's returns stay only as an anonymous count.
create function private.profiles_anonymise_returns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.returns
  set finder_id = null, owner_id = null, thank_you = null
  where finder_id = old.id or owner_id = old.id;
  return old;
end;
$$;

revoke all on function private.profiles_anonymise_returns() from public;

create trigger profiles_anonymise_returns
before delete on public.profiles
for each row execute function private.profiles_anonymise_returns();
