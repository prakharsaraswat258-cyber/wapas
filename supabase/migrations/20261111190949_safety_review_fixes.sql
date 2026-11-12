-- Phase 11 fixes.
-- 1. A block declines an approved claim; the chat page must still open (and
--    say it closed) even when nobody had written yet. Any claim that was ever
--    approved (approved_at, phase 10) keeps its chat page.

create or replace function private.get_chat(p_claim_id uuid)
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
    and (
      c.status in ('approved', 'lapsed')
      or c.approved_at is not null
      or exists (select 1 from public.messages m where m.claim_id = c.id)
    );
$$;
