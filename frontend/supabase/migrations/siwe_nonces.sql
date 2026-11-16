-- Part 4: one-time SIWE nonces. Idempotent; run after offchain_schema.sql.
-- A nonce is deleted when consumed (single use) and expires after a few minutes.
create table if not exists siwe_nonces (
    nonce       text primary key check (nonce ~ '^[A-Za-z0-9]{8,128}$'),
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null
);
create index if not exists siwe_nonces_expires_idx on siwe_nonces (expires_at);

alter table siwe_nonces enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table siwe_nonces from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table siwe_nonces from authenticated;
  end if;
end $$;
