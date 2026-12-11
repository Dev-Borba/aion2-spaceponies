-- MABEL portal — personagens cadastrados pelos próprios membros.
-- Aplicar com: psql "$DATABASE_URL" -f db/migrations/002_characters.sql

create table if not exists portal.characters (
  id              uuid primary key default gen_random_uuid(),
  discord_user_id text        not null check (discord_user_id ~ '^[0-9]{5,25}$'),
  name            text        not null check (char_length(name) between 2 and 24),
  region          text        not null check (region in ('SA', 'NAE', 'NAW', 'EU', 'AS')),
  server          text        not null check (char_length(server) between 2 and 32),
  faction         text        not null check (faction in ('elyos', 'asmodian')),
  class_slug      text        not null,
  level           integer     not null check (level between 1 and 99),
  combat_power    integer     not null check (combat_power between 0 and 10000000),
  is_main         boolean     not null default false,
  is_public       boolean     not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Um personagem só pode ser reivindicado por um membro.
create unique index if not exists characters_identity_uq on portal.characters (region, lower(server), lower(name));
create index if not exists characters_owner_idx on portal.characters (discord_user_id);

-- Histórico de evolução (uma linha sempre que CP ou nível mudam).
create table if not exists portal.character_snapshots (
  character_id uuid        not null references portal.characters (id) on delete cascade,
  combat_power integer     not null,
  level        integer     not null,
  recorded_at  timestamptz not null default now()
);
create index if not exists character_snapshots_idx on portal.character_snapshots (character_id, recorded_at desc);

comment on table portal.characters is
  'Personagens de AION 2 informados pelos próprios membros (sem coleta automática de dados da NC).';
