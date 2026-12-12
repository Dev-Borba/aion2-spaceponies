-- MABEL portal — mapa da comunidade (prints das regiões e pontos dos membros).
-- O portal aplica sozinho (src/lib/db.ts); este arquivo fica como referência.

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

-- Versão leve do mapa e categorias ampliadas (v2).
alter table portal.map_regions add column if not exists preview bytea;
alter table portal.map_markers drop constraint if exists map_markers_kind_check;
do $$ begin
  alter table portal.map_markers add constraint map_markers_kind_v2_chk
    check (kind in ('boss', 'npc', 'vendedor', 'missao', 'recurso', 'cubo', 'portal', 'poi'));
exception when duplicate_object then null; end $$;
