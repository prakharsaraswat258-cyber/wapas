-- One inbox row per chat. With the chat open, every message is read straight
-- away, so "a new alert whenever none is unread" still piled up a read row per
-- message. Now each person has one "New message" row per chat: while it's
-- unread nothing changes; once read, the next message makes it unread again
-- and moves it to the top (fresh created_at). Phase 08 pushes on that change.

-- Keep the newest row per chat and person, then make it unique.
delete from public.notifications n
using public.notifications newer
where n.type = 'new_message' and newer.type = 'new_message'
  and n.user_id = newer.user_id and n.link = newer.link
  and (n.created_at, n.id) < (newer.created_at, newer.id);

drop index public.notifications_one_unread_message_idx;
create unique index notifications_one_message_alert_idx
on public.notifications (user_id, link)
where type = 'new_message';

create or replace function private.messages_notify_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_recipient uuid;
  v_noun text;
begin
  select c.claimant_id, fp.finder_id, cat.slug
  into v
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  join public.categories cat on cat.id = fp.category_id
  where c.id = new.claim_id;

  v_recipient := case when new.sender_id = v.finder_id then v.claimant_id else v.finder_id end;
  if v_recipient is null then
    return null;
  end if;
  v_noun := private.item_noun(v.slug);

  -- Never the message text in the alert (phase 08 pushes these titles too).
  insert into public.notifications (user_id, type, title, body, link)
  values (
    v_recipient,
    'new_message',
    'New message from ' || private.first_name_of(new.sender_id),
    case when v_recipient = v.finder_id
      then 'About the ' || v_noun || ' you found. Reply to agree where to meet.'
      else 'About your ' || v_noun || '. Reply to agree where to meet.' end,
    '/chat/' || new.claim_id::text
  )
  on conflict (user_id, link) where type = 'new_message'
  do update set
    title = excluded.title,
    body = excluded.body,
    created_at = now(),
    read_at = null,
    pushed_at = null,
    emailed_at = null
  -- Already unread: leave it alone (one alert until it's read).
  where public.notifications.read_at is not null;
  return null;
end;
$$;
