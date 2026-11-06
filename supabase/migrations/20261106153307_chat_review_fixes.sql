-- Phase 06 review fixes.
-- 1. A banned user's token works for up to an hour: they can no longer read a
--    chat or join its Realtime topic (sending was already refused).
-- 2. When a claim goes (a finder deletes the post, so its claims cascade), the
--    inbox rows that open its chat go too, instead of leading to a 404.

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
    where c.id = p_claim_id
      and c.status = 'approved'
      and fp.status <> 'hidden'
      and (select auth.uid()) in (c.claimant_id, fp.finder_id)
  );
$$;

create function private.claims_drop_chat_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications where link = '/chat/' || old.id::text;
  return old;
end;
$$;

revoke all on function private.claims_drop_chat_alerts() from public;

create trigger claims_drop_chat_alerts
before delete on public.claims
for each row execute function private.claims_drop_chat_alerts();
