-- One select policy on claims instead of two (advisor 0006, multiple permissive
-- policies). Same rule: the claimant reads their own claims, the finder reads
-- every claim on their posts, nobody else reads any.
drop policy "Claimants read their own claims" on public.claims;
drop policy "Finders read claims on their posts" on public.claims;

create policy "Claimants and the finder read claims"
on public.claims for select
to authenticated
using (
  claimant_id = (select auth.uid())
  or exists (
    select 1 from public.found_posts fp
    where fp.id = found_post_id and fp.finder_id = (select auth.uid())
  )
);
