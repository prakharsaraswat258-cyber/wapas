-- Phase 08: alerts. Web push is the main channel, email the fallback (N1/D2).
--
-- * push_subscriptions: one row per user per device. Users read and delete
--   their own; only server code (service role) inserts, after checking the
--   session, so nobody can attach a subscription to someone else.
-- * email_pause: one row. When Gmail refuses a send for its daily cap, the
--   tick stops emailing until paused_until (the inbox and push carry on).
-- * claim_limit_reached (rule C2) now also raises a founder_alerts row, so the
--   founder email covers it as well as disputed returns.

-- ---------------------------------------------------------------------------
-- push_subscriptions
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text null check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);

comment on table public.push_subscriptions is
  'Web push subscriptions, per user and device. Inserted by server code only; users see and delete their own.';

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on table public.push_subscriptions from anon, authenticated;
grant select, delete on table public.push_subscriptions to authenticated;
grant all on table public.push_subscriptions to service_role;

create policy "Users see their own push subscriptions"
on public.push_subscriptions for select
to authenticated
using (user_id = (select auth.uid()));

create policy "Users remove their own push subscriptions"
on public.push_subscriptions for delete
to authenticated
using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- email_pause (server-only, a single row)
-- ---------------------------------------------------------------------------
create table public.email_pause (
  id smallint primary key default 1 check (id = 1),
  paused_until timestamptz null,
  reason text null check (reason is null or char_length(reason) <= 300),
  updated_at timestamptz not null default now()
);

comment on table public.email_pause is
  'Set when the email provider refuses sends for its daily cap. Server-only.';

insert into public.email_pause (id) values (1);

alter table public.email_pause enable row level security;
revoke all on table public.email_pause from anon, authenticated;
grant all on table public.email_pause to service_role;

-- ---------------------------------------------------------------------------
-- The tick's email query: unread alerts not emailed yet.
-- ---------------------------------------------------------------------------
create index notifications_email_due_idx
on public.notifications (created_at)
where read_at is null and emailed_at is null;

-- ---------------------------------------------------------------------------
-- Claim-limit hits (C2) become founder alerts too.
-- ---------------------------------------------------------------------------
create function private.founder_alert_from_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.founder_alerts (kind, found_post_id, meta)
  values (
    'claim_limit_reached',
    case when new.target_type = 'found_post' then new.target_id::uuid else null end,
    new.meta || jsonb_build_object('actor_id', new.actor_id)
  );
  return null;
end;
$$;

revoke all on function private.founder_alert_from_activity() from public;

create trigger activity_log_claim_limit_founder_alert
after insert on public.activity_log
for each row
when (new.action = 'claim_limit_reached')
execute function private.founder_alert_from_activity();
