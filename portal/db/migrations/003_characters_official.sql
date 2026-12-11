-- MABEL portal — ficha oficial dos personagens do ranking da legião.
-- O portal aplica sozinho (src/lib/db.ts); este arquivo fica como referência.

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
