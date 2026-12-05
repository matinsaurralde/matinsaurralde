-- Mala Junta schema (Postgres / Supabase / Neon). The server also runs this
-- automatically on first request (idempotent), so this file is optional.
create table if not exists mj_rooms (
  code text primary key,
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists mj_presence (
  code text not null references mj_rooms(code) on delete cascade,
  player_id text not null,
  last_seen bigint not null,
  primary key (code, player_id)
);
-- RLS on with no policies: the anon/public key can't read anything.
-- Only the server (connecting as the table owner) touches these tables.
alter table mj_rooms enable row level security;
alter table mj_presence enable row level security;
