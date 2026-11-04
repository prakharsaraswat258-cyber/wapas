-- Activity log: who did what and when (docs/blueprint/07-data.md, kept >= 1 year).
-- Only server code with the secret key writes or reads it, so RLS is on with no policies
-- and only service_role gets table grants.

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  -- No foreign key: log rows must outlive account deletion (06-rules P3, C1).
  actor_id uuid null,
  action text not null,
  target_type text null,
  target_id text null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.activity_log is
  'Who did what and when. Server-only (secret key). Keep at least 1 year.';

create index activity_log_created_at_idx on public.activity_log (created_at desc);
create index activity_log_actor_id_idx on public.activity_log (actor_id);

alter table public.activity_log enable row level security;

-- Explicit grants: nothing for the public roles, full access for server code.
revoke all on table public.activity_log from anon, authenticated;
grant select, insert on table public.activity_log to service_role;
