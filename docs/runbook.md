# Wapas runbook (founder's by-hand tasks)

Started in phase 07 with the fake-return task; phase 11 fills in the rest.
Run these in the Supabase dashboard → SQL Editor, on the right project. Each
block runs in one transaction, so it all happens or none of it does.

## Disputed return (RT4)

When an owner taps "Not yet" after the finder said it was returned, a row lands
in `founder_alerts` (kind `return_disputed`). Phase 08 emails it to you. Until
then, check by hand:

```sql
select fa.created_at, fa.meta, fp.short_id
from public.founder_alerts fa
left join public.found_posts fp on fp.id = fa.found_post_id
where fa.kind = 'return_disputed' and fa.resolved_at is null
order by fa.created_at;
```

Email both people (their addresses are in Authentication → Users, by the ids in
`meta`). If the owner later gets it back they can still tap "Got it back after
all" themselves. When it's sorted:

```sql
update public.founder_alerts set resolved_at = now() where id = '<alert id>';
```

## Finder not responding (C4b)

When a claim waits 7 days without the finder answering, the tick lapses the
post's pending claims, tags the post "finder not responding" (new claims wait)
and adds a `founder_alerts` row (kind `finder_not_responding`), which is
emailed to you. The claimants are already pointed to the block's desks. The tag
goes when the finder answers "Still have it?". If the post looks abandoned,
you may hide it:

```sql
select fa.created_at, fa.meta, fp.short_id, fp.status, fp.finder_unresponsive
from public.founder_alerts fa
left join public.found_posts fp on fp.id = fa.found_post_id
where fa.kind = 'finder_not_responding' and fa.resolved_at is null
order by fa.created_at;

-- To hide the post (it leaves every public page):
update public.found_posts set status = 'hidden' where short_id = '<short id>';
update public.founder_alerts set resolved_at = now() where id = '<alert id>';
```

## A return reported as fake (R5)

Points come off, badges it earned come off, and the return stops counting
publicly. The row is **kept** with `removed_at` set: it still blocks points
for the same pair for 30 days (R3), and the owner can't confirm it again
(`confirm_return` answers "already"). The post closes as "returned, not
confirmed", which also closes the chat's handover.

```sql
begin;

-- 1. Look first. Note finder_id and owner_id for the log.
select r.id, r.finder_id, r.owner_id, r.points_given, r.badge_level, r.owner_confirmed_at, r.removed_at, fp.short_id
from public.returns r
left join public.found_posts fp on fp.id = r.found_post_id
where r.id = '<return id>';

-- 2. Take the points back from the finder.
update public.profiles p
set points = greatest(0, p.points - r.points_given)
from public.returns r
where r.id = '<return id>' and r.removed_at is null and p.id = r.finder_id;

-- 3. Mark it removed: no longer counted, publicly or for badges.
update public.returns set removed_at = now() where id = '<return id>' and removed_at is null;

-- 4. Remove badges the finder no longer has enough rewarded returns for.
delete from public.badges b
using public.returns r
where r.id = '<return id>'
  and b.person_id = r.finder_id
  and b.level > (
    select count(*) from public.returns x
    where x.finder_id = r.finder_id and x.owner_confirmed_at is not null
      and x.removed_at is null and x.points_given > 0
  );

-- 5. Close the post.
update public.found_posts fp
set status = 'returned_unconfirmed'
from public.returns r
where r.id = '<return id>' and fp.id = r.found_post_id;

insert into public.activity_log (actor_id, action, target_type, target_id, meta)
select null, 'return_removed_fake', 'return', r.id::text,
       jsonb_build_object('by', 'founder', 'finder_id', r.finder_id, 'owner_id', r.owner_id, 'points', r.points_given)
from public.returns r where r.id = '<return id>';

commit;
```

To see whether someone has been here before (second time → ban):

```sql
select created_at, meta from public.activity_log
where action = 'return_removed_fake'
  and (meta->>'finder_id' = '<user id>' or meta->>'owner_id' = '<user id>');
```

**Second time for the same person → ban** (R5):

```sql
update public.profiles set status = 'banned' where id = '<user id>';
insert into public.activity_log (actor_id, action, target_type, target_id, meta)
values (null, 'user_banned', 'profile', '<user id>', '{"reason": "fake return, second time"}');
```

The proxy signs a banned user out on their next request, and every write
policy refuses them.

## Alerts and email (phase 08)

**Turn on the 5-minute tick** (phase 13, after the site is deployed): open
`supabase/cron/schedule-tick.sql`, put in the real site URL and `CRON_SECRET`,
and run it once in the production project's SQL editor. Never commit those
values. The file's comments show how to check runs, change the URL and stop it.

**Founder emails** go to `FOUNDER_EMAIL`: disputed returns (RT4) and claim-limit
hits (C2). Each one is a `founder_alerts` row; set `resolved_at` once sorted.

**"EMAIL IS NOT SENDING" in the host's logs:** the Gmail login failed (a changed
Google password revokes App Passwords). Make a new App Password, update
`SMTP_PASS` on the host. Nothing is lost: the alerts wait and go on the next tick.

**Gmail's daily cap:** when Gmail refuses a send for its daily limit, email
pauses until midnight (Kolkata); the inbox and push carry on. To check or end
the pause early:

```sql
select paused_until, reason from public.email_pause;
update public.email_pause set paused_until = null where id = 1;
```
