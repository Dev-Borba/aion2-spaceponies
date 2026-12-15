import "server-only";
import { Pool } from "pg";
import { env } from "@/lib/env";

/**
 * Conexão única com o PostgreSQL compartilhado com o bot (aion2-spaceponies).
 * Tabelas do bot ficam no schema public; as do portal, no schema `portal`.
 * Sem DATABASE_URL (ou com SETTINGS_DRIVER=memory) o portal usa memória do processo.
 */
const g = globalThis as unknown as { __mabelPool?: Pool; __mabelSchema?: Promise<void> };

export const dbConfigured = () => env.SETTINGS_DRIVER === "postgres" && Boolean(env.DATABASE_URL);

export function db() {
  return (g.__mabelPool ??= new Pool({ connectionString: env.DATABASE_URL, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 }));
}

export async function pingDb() {
  try {
    await db().query("select 1");
    return true;
  } catch {
    return false;
  }
}

/** Schema próprio do portal. Idempotente; roda uma vez por processo, com lock para várias réplicas. */
const PORTAL_SCHEMA = `
create schema if not exists portal;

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
create unique index if not exists characters_identity_uq on portal.characters (region, lower(server), lower(name));
create index if not exists characters_owner_idx on portal.characters (discord_user_id);

create table if not exists portal.character_snapshots (
  character_id uuid        not null references portal.characters (id) on delete cascade,
  combat_power integer     not null,
  level        integer     not null,
  recorded_at  timestamptz not null default now()
);
create index if not exists character_snapshots_idx on portal.character_snapshots (character_id, recorded_at desc);

-- Ficha oficial do personagem (ranking da legião confere no jogo).
alter table portal.characters add column if not exists official_id        text;
alter table portal.characters add column if not exists official_server_id text;
alter table portal.characters add column if not exists item_level         integer;
alter table portal.characters add column if not exists legion             text;
alter table portal.characters add column if not exists synced_at          timestamptz;
alter table portal.characters add column if not exists sync_status        text;
do $$ begin
  alter table portal.characters add constraint characters_sync_status_chk check (sync_status in ('ok', 'missing'));
exception when duplicate_object then null; end $$;
create index if not exists characters_synced_idx on portal.characters (synced_at nulls first);

-- Mapa da comunidade: prints das regiões (staff) e pontos marcados pelos membros.
create table if not exists portal.map_regions (
  id         uuid primary key default gen_random_uuid(),
  name       text        not null check (char_length(name) between 2 and 40),
  image      bytea       not null,
  width      integer     not null check (width between 64 and 8192),
  height     integer     not null check (height between 64 and 8192),
  created_by text        not null check (created_by ~ '^[0-9]{5,25}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists map_regions_name_uq on portal.map_regions (lower(name));

create table if not exists portal.map_markers (
  id         uuid primary key default gen_random_uuid(),
  region_id  uuid        not null references portal.map_regions (id) on delete cascade,
  kind       text        not null check (kind in ('npc', 'boss', 'recurso', 'missao', 'poi')),
  name       text        not null check (char_length(name) between 2 and 60),
  note       text        not null default '' check (char_length(note) <= 300),
  x          real        not null check (x between 0 and 1),
  y          real        not null check (y between 0 and 1),
  created_by text        not null check (created_by ~ '^[0-9]{5,25}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists map_markers_region_idx on portal.map_markers (region_id);
create index if not exists map_markers_owner_idx on portal.map_markers (created_by, created_at desc);

-- Versão leve do mapa (abre primeiro; a de alta definição carrega ao aproximar).
alter table portal.map_regions add column if not exists preview bytea;
-- Categorias ampliadas (v2).
alter table portal.map_markers drop constraint if exists map_markers_kind_check;
do $$ begin
  alter table portal.map_markers add constraint map_markers_kind_v2_chk
    check (kind in ('boss', 'npc', 'vendedor', 'missao', 'recurso', 'cubo', 'portal', 'poi'));
exception when duplicate_object then null; end $$;

-- Catálogo de itens do Equipment Planner: só itens vistos em personagens reais (fichas abertas e coleta lenta).
create table if not exists portal.aion2_items (
  item_id        bigint primary key,
  name           text        not null,
  grade          text        not null default '',
  grade_name     text        not null default '',
  icon           text,
  slot_group     text        not null,
  slot_label     text        not null default '',
  category       text        not null default '',
  level          integer,
  classes        text[]      not null default '{}',
  seen_classes   text[]      not null default '{}',
  race           text        not null default '',
  max_enchant    integer,
  stats          jsonb,
  stats_at       timestamptz,
  wearer_region  text,
  wearer_server  text,
  wearer_id      text,
  wearer_slot    integer,
  wearer_seen_at timestamptz,
  first_seen     timestamptz not null default now()
);
create index if not exists aion2_items_slot_idx on portal.aion2_items (slot_group, level desc nulls last);
create index if not exists aion2_items_pending_idx on portal.aion2_items (stats_at nulls first) where wearer_id is not null;

-- Fila da coleta lenta: personagens achados na busca oficial, lidos um de cada vez.
create table if not exists portal.aion2_crawl (
  region       text        not null,
  server_id    text        not null,
  character_id text        not null,
  level        integer,
  class_name   text        not null default '',
  found_at     timestamptz not null default now(),
  read_at      timestamptz,
  primary key (region, server_id, character_id)
);
create index if not exists aion2_crawl_next_idx on portal.aion2_crawl (read_at nulls first, level desc nulls last);

-- Receitas de fabricação cadastradas pela staff do site (o jogo não publica receitas).
create table if not exists portal.aion2_recipes (
  id          uuid        primary key,
  product     text        not null,
  yield       integer     not null default 1,
  fee         bigint      not null default 0,
  category    text        not null default '',
  note        text        not null default '',
  ingredients jsonb       not null,
  created_by  text        not null,
  updated_by  text        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists aion2_recipes_product_idx on portal.aion2_recipes (lower(product));

-- Ícones de itens das receitas (64×64 webp), enviados pela staff; a chave é o nome normalizado.
create table if not exists portal.aion2_item_icons (
  name_key   text        primary key,
  name       text        not null,
  image      bytea       not null,
  updated_by text        not null,
  updated_at timestamptz not null default now()
);

create table if not exists portal.aion2_kv (
  key        text primary key,
  value      text        not null,
  updated_at timestamptz not null default now()
);

-- Ranking semanal no Discord (quem mais subiu de CP): o site posta domingo às 20h de Brasília.
-- last_week = data do domingo já postado (trava para não postar duas vezes).
create table if not exists portal.legion_weekly (
  guild_id       text        primary key check (guild_id ~ '^[0-9]{17,20}$'),
  enabled        boolean     not null default false,
  channel_id     text        check (channel_id is null or channel_id ~ '^[0-9]{17,20}$'),
  revision       integer     not null default 1,
  updated_by     text        not null,
  updated_at     timestamptz not null default now(),
  last_week      text,
  last_posted_at timestamptz,
  last_error     text
);
`;

export function ensurePortalSchema() {
  g.__mabelSchema ??= (async () => {
    const client = await db().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext('mabel-portal-schema'))");
      await client.query(PORTAL_SCHEMA);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      g.__mabelSchema = undefined;
      throw e;
    } finally {
      client.release();
    }
  })();
  return g.__mabelSchema;
}
