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

-- To hide the post (it leaves every public page; private.unhide_post puts it back):
select private.hide_post((select id from public.found_posts where short_id = '<short id>'), '{"by": "founder", "why": "C4b"}');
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
select private.ban_user('<user id>', 'fake return, second time');
```

This is the same ban as "Ban a user" below: it also stores the email hash, so
they can't delete the account and sign up again with the same email (A4).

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

## Reports (phase 11: A1, A2, A6, M2)

Every report emails `FOUNDER_EMAIL` straight away (if that fails, the tick's
founder email carries it as a `founder_alerts` row of kind `report`). Look at
each within 24 hours. "URGENT: remove within 24 hours" = an abusive message (A6).

```sql
-- Open reports, newest first, with what they point at.
select r.id, r.created_at, r.target_type, r.reason, r.note, r.target_id, r.about_id, fp.short_id, fp.status
from public.reports r
left join public.found_posts fp on fp.id = r.found_post_id
where r.status = 'open'
order by r.created_at desc;

-- A reported message's text:
select body, sender_id, created_at from public.messages where id = '<target_id>';

-- Earlier reports about the same person (M2: money, first time a warning, second time a ban):
select created_at, reason, target_type, status from public.reports where about_id = '<about_id>' order by created_at;

-- Done with a report:
update public.reports set status = 'acted' where id = '<report id>';      -- you did something
update public.reports set status = 'dismissed' where id = '<report id>';  -- nothing wrong
update public.founder_alerts set resolved_at = now() where kind = 'report' and meta->>'report_id' = '<report id>';
```

To remove one abusive message for good: `delete from public.messages where id = '<message id>';`

## Hide or unhide a post (A2, A6, PO4)

A post hides itself at 3 reports from 3 accounts. Hidden posts leave the feed,
search and matching; the item page says "This post is being checked."; open
claims wait. Both functions log to `activity_log`.

```sql
-- Hide by hand (a face, ID number or private message in the photo: hide, then ask the finder to retake):
select private.hide_post((select id from public.found_posts where short_id = '<short id>'), '{"by": "founder"}');

-- Put it back as it was (also dismisses its open reports, so new ones count from zero):
select private.unhide_post('<short id>');

-- Or delete it for good (claimants are told):
delete from public.found_posts where short_id = '<short id>';
```

**A photo with a face, an ID number or a private message (PO4).** Hiding takes
the post off every page, but the photo file is still at its public link (it may
have been shared). Take the file down too:

1. Find the files: `select finder_id, photo_path, thumb_path from public.found_posts where short_id = '<short id>';`
2. Supabase dashboard → Storage → `found-photos` → the `<finder_id>` folder → delete both files
   (`photo_path` and `thumb_path`). Do this in the dashboard, not with SQL on `storage.objects`.
3. Email the finder (their address is in Authentication → Users): ask them to post the item again with a
   photo that shows only the item. Then delete the old post (SQL above).

Deleting a post for good also leaves its two photo files in storage: remove them the same way.

**Account deletion left photos behind.** If the server log says
`ACCOUNT DELETION: photos left in storage for <user id>`, delete that folder in
Storage → `found-photos` and `found-photos-private` (their posts are already gone).

## Ban a user (A4, M2, R5)

Sets `profiles.status = 'banned'`, stores the SHA-256 of their lowercased email
so the same email can't sign up again, ends their open claims, hides their open
posts (and ends the claims waiting on them), and logs `user_banned`. Unbanning
doesn't unhide the posts: use `private.unhide_post` for each one you want back. The proxy signs them out on their next request.

```sql
select private.ban_user('<user id>', 'asked for money, second time');
-- Undo:
select private.unban_user('<user id>', 'appeal accepted');
```

## Close a desk-seeded post (E3)

```sql
update public.found_posts set status = 'unclaimed_closed'
where short_id = '<short id>' and seeded_by_founder;
```

## Add or edit a desk

Only list a desk after visiting it and noting permission.

```sql
insert into public.desks (block_id, name, where_in_block, hours, kind, last_checked_on, permission_noted_on, active)
values ((select id from public.blocks where slug = '<block slug>'), 'Block 34 security post', 'Ground floor, by the main door',
        'Mon-Sat 9:00-17:00', 'security', current_date, current_date, true);

update public.desks
set hours = '<hours>', where_in_block = '<where>', last_checked_on = current_date, permission_noted_on = current_date
where id = '<desk id>';

-- Take it off the list:
update public.desks set active = false where id = '<desk id>';
```
