-- Phase 06: the private chat between the finder and the approved claimant
-- (rules P1, P2, C6; permissions table in docs/blueprint/06-rules.md).
--
-- * messages: text only, 1-500 characters. Only the finder of the claim's post
--   and the approved claimant read or write them, and only while the claim is
--   approved. sender_id is always the caller (with check).
-- * A trigger broadcasts each insert and read receipt on the private Realtime
--   topic chat:<claim_id> (realtime.broadcast_changes); a policy on
--   realtime.messages lets only the two participants receive it.
-- * The other side gets one "New message from ..." alert per chat until they
--   read it (partial unique index), so the inbox doesn't flood.
-- * get_chat / get_my_chats / mark_chat_read: first names only (rule P1).

-- ---------------------------------------------------------------------------
-- Who may use a chat: the finder of the post or the approved claimant, while
-- the claim is approved and the post isn't hidden by a moderator.
-- ---------------------------------------------------------------------------
create function private.is_chat_open_for_me(p_claim_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.found_posts fp on fp.id = c.found_post_id
    where c.id = p_claim_id
      and c.status = 'approved'
      and fp.status <> 'hidden'
      and (select auth.uid()) in (c.claimant_id, fp.finder_id)
  );
$$;

-- Realtime topics look like chat:<claim uuid>. Anything else is refused.
create function private.can_join_chat_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null or p_topic !~ '^chat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_chat_open_for_me(substr(p_topic, 6)::uuid);
end;
$$;

revoke all on function private.is_chat_open_for_me(uuid) from public;
revoke all on function private.can_join_chat_topic(text) from public;
grant execute on function private.is_chat_open_for_me(uuid) to authenticated;
grant execute on function private.can_join_chat_topic(text) to authenticated;

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- Text only (no media in V1): trimmed, not blank, no control characters
  -- other than tab and line breaks.
  body text not null check (
    char_length(body) between 1 and 500
    and body = btrim(body, E' \t\r\n')
    and body !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
  ),
  created_at timestamptz not null default now(),
  -- Set by mark_chat_read when the other side opens the chat ("Seen").
  read_at timestamptz null
);

comment on table public.messages is
  'Chat between a post''s finder and its approved claimant (rule P2). Readable and writable by those two only, while the claim is approved.';

create index messages_claim_id_created_at_idx on public.messages (claim_id, created_at);
create index messages_sender_id_idx on public.messages (sender_id);

alter table public.messages enable row level security;
revoke all on table public.messages from anon, authenticated;
grant select on table public.messages to authenticated;
-- id, created_at and read_at are never written by the client.
grant insert (claim_id, sender_id, body) on table public.messages to authenticated;
grant all on table public.messages to service_role;

create policy "Chat participants read messages"
on public.messages for select
to authenticated
using (private.is_chat_open_for_me(claim_id));

create policy "Chat participants send messages as themselves"
on public.messages for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and (select private.is_active_member())
  and private.is_chat_open_for_me(claim_id)
);

-- ---------------------------------------------------------------------------
-- One unread "new message" alert per chat (until read).
-- ---------------------------------------------------------------------------
create unique index notifications_one_unread_message_idx
on public.notifications (user_id, link)
where type = 'new_message' and read_at is null;

create function private.messages_notify_recipient()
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
  on conflict (user_id, link) where type = 'new_message' and read_at is null do nothing;
  return null;
end;
$$;

create trigger messages_notify_recipient
after insert on public.messages
for each row execute function private.messages_notify_recipient();

-- ---------------------------------------------------------------------------
-- Realtime Broadcast: new messages and read receipts on chat:<claim_id>.
-- ---------------------------------------------------------------------------
create function private.messages_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.broadcast_changes(
    'chat:' || new.claim_id::text,
    tg_op,
    tg_op,
    tg_table_name,
    tg_table_schema,
    new,
    old
  );
  return null;
end;
$$;

create trigger messages_broadcast
after insert or update of read_at on public.messages
for each row execute function private.messages_broadcast();

revoke all on function private.messages_notify_recipient() from public;
revoke all on function private.messages_broadcast() from public;

-- Only the two participants may join (and so receive) a chat topic. Nobody
-- may send broadcasts from the client: there is no insert policy.
create policy "Chat participants receive their chat"
on realtime.messages for select
to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and private.can_join_chat_topic((select realtime.topic()))
);

-- ---------------------------------------------------------------------------
-- Reads for the chat screen and Me
-- ---------------------------------------------------------------------------

-- One chat for a participant, whatever the claim's status (so a closed chat
-- can say so). No rows for anyone else, which the page turns into a 404.
create function private.get_chat(p_claim_id uuid)
returns table (
  claim_id uuid, claim_status text, is_finder boolean, other_first_name text,
  found_post_id uuid, short_id text, category_id uuid, block_id uuid, post_status text,
  desk_id uuid, photo_path text, thumb_path text, photo_is_private boolean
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
    fp.photo_is_private
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.id = p_claim_id
    and (select auth.uid()) in (c.claimant_id, fp.finder_id)
    -- Only claims that were approved ever had a chat: approved now, lapsed
    -- (an approval that ran out, phase 10), or any claim with messages.
    and (c.status in ('approved', 'lapsed') or exists (select 1 from public.messages m where m.claim_id = c.id));
$$;

-- My open chats (approved claims I'm part of), for links in Me.
create function private.get_my_chats()
returns table (claim_id uuid, found_post_id uuid, is_finder boolean, other_first_name text, unread integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, fp.id, fp.finder_id = (select auth.uid()),
    private.first_name_of(case when fp.finder_id = (select auth.uid()) then c.claimant_id else fp.finder_id end),
    (select count(*)::integer from public.messages m
     where m.claim_id = c.id and m.sender_id <> (select auth.uid()) and m.read_at is null)
  from public.claims c
  join public.found_posts fp on fp.id = c.found_post_id
  where c.status = 'approved'
    and fp.status <> 'hidden'
    and (select auth.uid()) in (c.claimant_id, fp.finder_id)
  order by c.decided_at desc
  limit 100;
$$;

-- Opening the chat: the other side's messages are "Seen", and this chat's
-- unread message alert is read.
create function private.mark_chat_read(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'Sign in again to read this chat.' using errcode = 'insufficient_privilege';
  end if;
  if not private.is_chat_open_for_me(p_claim_id) then
    return;
  end if;
  update public.messages
  set read_at = now()
  where claim_id = p_claim_id and sender_id <> v_uid and read_at is null;
  update public.notifications
  set read_at = now()
  where user_id = v_uid and type = 'new_message' and link = '/chat/' || p_claim_id::text and read_at is null;
end;
$$;

revoke all on function private.get_chat(uuid) from public;
revoke all on function private.get_my_chats() from public;
revoke all on function private.mark_chat_read(uuid) from public;
grant execute on function private.get_chat(uuid) to authenticated;
grant execute on function private.get_my_chats() to authenticated;
grant execute on function private.mark_chat_read(uuid) to authenticated;

create function public.get_chat(p_claim_id uuid)
returns table (
  claim_id uuid, claim_status text, is_finder boolean, other_first_name text,
  found_post_id uuid, short_id text, category_id uuid, block_id uuid, post_status text,
  desk_id uuid, photo_path text, thumb_path text, photo_is_private boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_chat(p_claim_id) $$;

create function public.get_my_chats()
returns table (claim_id uuid, found_post_id uuid, is_finder boolean, other_first_name text, unread integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_my_chats() $$;

create function public.mark_chat_read(p_claim_id uuid)
returns void
language sql security invoker set search_path = ''
as $$ select private.mark_chat_read(p_claim_id) $$;

revoke all on function public.get_chat(uuid) from public, anon;
revoke all on function public.get_my_chats() from public, anon;
revoke all on function public.mark_chat_read(uuid) from public, anon;
grant execute on function public.get_chat(uuid) to authenticated;
grant execute on function public.get_my_chats() to authenticated;
grant execute on function public.mark_chat_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The "says it's yours" alert now opens the chat (entry point, rule P2).
-- ---------------------------------------------------------------------------
create or replace function private.approve_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v record;
  v_finder text;
begin
  select * into v from private.lock_claim_for_finder(p_claim_id);
  if v.claim_status not in ('pending', 'follow_up_asked') then
    raise exception 'This claim has already been decided.' using errcode = 'check_violation';
  end if;
  if v.post_status <> 'with_finder' then
    raise exception 'This item isn''t with you any more.' using errcode = 'check_violation';
  end if;

  update public.claims set status = 'approved', decided_at = now() where id = v.claim_id;
  -- The status trigger declines every other open claim with a polite note (rule C3).
  update public.found_posts set status = 'claimed' where id = v.post_id;

  v_finder := private.first_name_of(v_uid);
  perform private.notify(
    v.claimant_id,
    'claim_approved',
    v_finder || ' says it''s yours',
    'Your claim for the ' || private.item_noun(v.category_slug) || ' was accepted. Chat with '
      || v_finder || ' to agree where to meet.',
    '/chat/' || v.claim_id::text
  );
  perform private.log_activity(v_uid, 'claim_approved', v.post_id, jsonb_build_object('claim_id', v.claim_id));
end;
$$;
