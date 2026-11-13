create table if not exists profiles (
    wallet_address  text primary key check (wallet_address ~ '^0x[0-9a-f]{40}$'),
    name            text check (char_length(name) <= 200),
    student_number  text check (char_length(student_number) <= 100),
    thesis_title    text check (char_length(thesis_title) <= 500),
    updated_at      timestamptz not null default now()
);

create table if not exists auth_sessions (
    id              text primary key check (id ~ '^[A-Za-z0-9_-]{16,128}$'),
    wallet_address  text not null check (wallet_address ~ '^0x[0-9a-f]{40}$'),
    chain_id        integer not null,
    created_at      timestamptz not null default now(),
    expires_at      timestamptz not null,
    revoked_at      timestamptz
);
create index if not exists auth_sessions_wallet_idx on auth_sessions (wallet_address);

create table if not exists chain_sync_state (
    chain_id          integer not null,
    contract_address  text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
    stream            text not null,
    deploy_block      bigint not null check (deploy_block >= 0),
    next_block        bigint not null check (next_block >= 0),
    synced_at         timestamptz,
    primary key (chain_id, contract_address, stream)
);

create table if not exists supervisor_assignments (
    chain_id            integer not null,
    contract_address    text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
    student_address     text not null check (student_address ~ '^0x[0-9a-f]{40}$'),
    supervisor_address  text not null check (supervisor_address ~ '^0x[0-9a-f]{40}$'),
    block_number        bigint not null,
    log_index           integer not null,
    tx_hash             text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
    primary key (chain_id, contract_address, student_address)
);
create index if not exists supervisor_assignments_supervisor_idx
    on supervisor_assignments (chain_id, contract_address, supervisor_address, student_address);

create table if not exists student_roles (
    chain_id          integer not null,
    contract_address  text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
    account_address   text not null check (account_address ~ '^0x[0-9a-f]{40}$'),
    has_role          boolean not null,
    block_number      bigint not null,
    log_index         integer not null,
    primary key (chain_id, contract_address, account_address)
);

create table if not exists logbooks (
    chain_id          integer not null,
    contract_address  text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
    entry_id          text not null check (entry_id ~ '^[1-9][0-9]{0,77}$'),
    student_address   text not null check (student_address ~ '^0x[0-9a-f]{40}$'),
    hash_version      text not null check (hash_version = 'text-v1'),
    title             text not null check (char_length(title) between 1 and 150),
    title_hash        text not null check (title_hash ~ '^0x[0-9a-f]{64}$'),
    created_tx_hash   text not null check (created_tx_hash ~ '^0x[0-9a-f]{64}$'),
    deleted_tx_hash   text check (deleted_tx_hash ~ '^0x[0-9a-f]{64}$'),
    created_at        timestamptz not null default now(),
    deleted_at        timestamptz,
    primary key (chain_id, contract_address, entry_id)
);
create index if not exists logbooks_student_idx on logbooks (chain_id, contract_address, student_address);

create table if not exists logbook_note_versions (
    id                bigint generated always as identity primary key,
    chain_id          integer not null,
    contract_address  text not null,
    entry_id          text not null,
    operation         text not null check (operation in ('create', 'update')),
    hash_version      text not null check (hash_version = 'text-v1'),
    notes             text not null check (char_length(notes) between 1 and 10000),
    notes_hash        text not null check (notes_hash ~ '^0x[0-9a-f]{64}$'),
    session_date      text not null check (session_date ~ '^[1-9][0-9]{0,19}$'),
    draft_id          text not null,
    tx_hash           text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
    block_number      bigint not null,
    created_at        timestamptz not null default now(),
    unique (chain_id, contract_address, tx_hash),
    foreign key (chain_id, contract_address, entry_id) references logbooks (chain_id, contract_address, entry_id)
);
create index if not exists logbook_note_versions_lookup_idx
    on logbook_note_versions (chain_id, contract_address, entry_id, notes_hash);

create table if not exists logbook_reviews (
    id                   bigint generated always as identity primary key,
    chain_id             integer not null,
    contract_address     text not null,
    entry_id             text not null,
    reviewer_address     text not null check (reviewer_address ~ '^0x[0-9a-f]{40}$'),
    approve              boolean not null,
    hash_version         text not null check (hash_version = 'text-v1'),
    feedback             text check (char_length(feedback) between 1 and 5000),
    feedback_hash        text not null check (feedback_hash ~ '^0x[0-9a-f]{64}$'),
    expected_notes_hash  text not null check (expected_notes_hash ~ '^0x[0-9a-f]{64}$'),
    reviewed_notes_hash  text not null check (reviewed_notes_hash ~ '^0x[0-9a-f]{64}$'),
    draft_id             text not null,
    tx_hash              text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
    block_number         bigint not null,
    created_at           timestamptz not null default now(),
    unique (chain_id, contract_address, tx_hash),
    check ((feedback is null) = (feedback_hash = '0x0000000000000000000000000000000000000000000000000000000000000000')),
    check (approve or feedback is not null),
    foreign key (chain_id, contract_address, entry_id) references logbooks (chain_id, contract_address, entry_id)
);
create index if not exists logbook_reviews_lookup_idx
    on logbook_reviews (chain_id, contract_address, entry_id, feedback_hash);

create table if not exists logbook_drafts (
    id                text primary key check (id ~ '^[A-Za-z0-9_-]{1,128}$'),
    owner_address     text not null check (owner_address ~ '^0x[0-9a-f]{40}$'),
    operation         text not null check (operation in ('create', 'update', 'delete', 'review')),
    chain_id          integer not null,
    contract_address  text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
    entry_id          text check (entry_id ~ '^[1-9][0-9]{0,77}$'),
    hash_version      text not null check (hash_version = 'text-v1'),
    payload           jsonb not null,
    status            text not null default 'open' check (status in ('open', 'submitted', 'synced', 'failed')),
    tx_hash           text check (tx_hash ~ '^0x[0-9a-f]{64}$'),
    failure_code      text,
    synced_entry_id   text,
    created_at        timestamptz not null default now(),
    expires_at        timestamptz not null,
    submitted_at      timestamptz,
    synced_at         timestamptz,
    unique (chain_id, contract_address, tx_hash),
    check ((operation = 'create') = (entry_id is null))
);
create index if not exists logbook_drafts_owner_idx on logbook_drafts (owner_address, created_at desc);
create index if not exists logbook_drafts_watch_idx on logbook_drafts (status) where status = 'submitted';

do $$
declare t text;
begin
  foreach t in array array['profiles','auth_sessions','chain_sync_state','supervisor_assignments',
                           'student_roles','logbooks','logbook_note_versions','logbook_reviews','logbook_drafts']
  loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on table %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on table %I from authenticated', t);
    end if;
  end loop;
end $$;
