# Wapas runbook (founder's by-hand tasks)

Started in phase 07 with the fake-return task; phase 11 fills in moderation;
phase 12 adds the weekly routine (start at "Every Monday" below).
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

## Every Monday: the weekly numbers (phase 12)

Paste `supabase/queries/weekly-numbers.sql` into the SQL Editor and run it.
It's read-only. It shows the last 7 days next to the 7 before:

- **Confirmed returns** is the main number (owner-confirmed only, fake ones removed).
- Found posts (desk-seeded ones on their own row), claims, the median seconds to
  post for returning finders (aim: 60 or less), % of posts claimed within 72
  hours, % of claims the finder answered within 24 hours.
- "(now)" rows: open reports, hidden posts, desk-seeded posts still open after
  14 days, desks not checked in 30 days. Anything above 0 has a section below.

Never round these up or share an estimate: only the real numbers (promise 5).

## Every day: check new ID-card posts the same day (PO2, PO4)

Once a day (evening is fine), so every ID-card post is checked the day it goes
up. Look at each new ID-card photo (Storage → `found-photos-private`) and check
the name, face and number are covered. If not, hide the post (see "Hide or
unhide a post") and email the finder to repost with them covered.

```sql
select fp.short_id, fp.created_at, fp.photo_path, fp.id_initial, b.name as block
from public.found_posts fp
join public.categories c on c.id = fp.category_id
join public.blocks b on b.id = fp.block_id
where c.slug = 'id-card' and fp.created_at > now() - interval '1 day' and fp.hidden_at is null
order by fp.created_at desc;
```

## Add a desk after a visit

Only list a desk you've visited, where someone agreed to hold found items.
Write down who agreed and the date. Then use "Add or edit a desk" above:
`permission_noted_on` = the day they agreed, `hours` as they told you,
`last_checked_on` = today. Then print its block's poster (below).

## Monthly desk re-check

The weekly numbers show "Desks not checked in 30 days". Visit or call each one:
still holding items, same hours? Then:

```sql
-- Desks due a check:
select d.id, b.name as block, d.name, d.hours, d.last_checked_on
from public.desks d join public.blocks b on b.id = d.block_id
where d.active and not d.is_sample and (d.last_checked_on is null or d.last_checked_on < current_date - 30)
order by d.last_checked_on nulls first;

-- Checked and still fine:
update public.desks set last_checked_on = current_date where id = '<desk id>';
-- New hours:
update public.desks set hours = '<hours>', last_checked_on = current_date where id = '<desk id>';
-- No longer holding items:
update public.desks set active = false where id = '<desk id>';
```

## Seed an item a desk is holding (with the desk's permission)

Only when the desk agreed to have its items listed. The post has no hidden
question, so check ownership yourself at the desk handover (ask what's on it,
or for the name on an ID card). Photo optional; if you add one, take it with
no faces, names or screens in view, and upload a copy without location data.
Close it within 14 days or when the desk says it's gone (rule E3, "Close a
desk-seeded post" above; the weekly numbers count the ones still open).

```sql
insert into public.found_posts (category_id, block_id, desk_id, status, room_spot, seeded_by_founder)
values (
  (select id from public.categories where slug = '<category slug>'),
  (select id from public.blocks where slug = '<block slug>'),
  '<desk id>', 'at_desk', '', true
)
returning short_id;
-- ID cards also need: photo_is_private = true, id_initial = '<first letter>'.
-- With a photo: upload it in Storage to found-photos/founder/<short id>.jpg
-- (and -thumb.jpg at 480 px), then:
update public.found_posts
set photo_path = 'founder/<short id>.jpg', thumb_path = 'founder/<short id>-thumb.jpg'
where short_id = '<short id>';
```

## Handle reports within 24 hours

Each report email is one job: open it, look (section "Reports"), then act or
dismiss the same day. An "URGENT" email (abusive message) means remove it now.
Theft is never handled here: point people to campus security or the police.

## Disputes by email

When someone emails about a return or a claim (wrong person got it, owner says
"not yet", finder didn't hand it over):

1. Reply within a day: thank them and say you're looking.
2. Look up the post and its claims and return:
   ```sql
   select fp.short_id, fp.status, c.id as claim_id, c.status as claim_status, c.created_at, c.decided_at,
          r.marked_by, r.owner_confirmed_at, r.disputed, r.removed_at
   from public.found_posts fp
   left join public.claims c on c.found_post_id = fp.id
   left join public.returns r on r.claim_id = c.id
   where fp.short_id = '<short id>';
   ```
3. Ask each side for their account by email. Never pass on one person's email
   to the other (promise 3).
4. Decide, then use "Disputed return", "A return reported as fake" or "Ban a
   user" above. Reply to both with what you did. Never blame the finder for
   asking a check question (promise 4).

## Perks for top Returners (M3)

Only if a campus shop offers something. In the first days of each month, take
last month's top Returners (only people who opted in) and email them from
Wapas's address. This query is the `/returners` list for last month, with the
email you need, top first (same rules: owner-confirmed returns that earned
points, not removed, not on sample posts). Use the emails only to thank these
people:

```sql
with last_month as (
  select (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month') at time zone 'Asia/Kolkata' as since,
         date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as until
)
select p.first_name, u.email, count(*) as returns, min(r.owner_confirmed_at) as first_return
from public.returns r
cross join last_month m
join public.profiles p on p.id = r.finder_id
join auth.users u on u.id = p.id
left join public.found_posts fp on fp.id = r.found_post_id
where r.owner_confirmed_at >= m.since and r.owner_confirmed_at < m.until
  and r.removed_at is null and r.points_given > 0 and not coalesce(fp.is_sample, false)
  and p.on_returners_list and p.status = 'active'
group by p.id, p.first_name, u.email
order by returns desc, first_return
limit 10;
```

The perk is handed over in person or by the shop. No cash value, no codes in
the app, nothing to redeem (M3). Never offer perks for posting.

## Print a block poster

Open `https://<site>/poster/<block slug>` in Chrome on a laptop (for example
`/poster/block-34`). Print → Destination "Save as PDF" or the printer, Paper
A4, Margins **None**, **Background graphics** on, Scale 100. It fits one page.
Scan the printed QR with a phone first: it should open the post form with the
block picked. Putting posters up needs permission (launch check item).
