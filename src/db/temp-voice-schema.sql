-- Salas de voz temporárias: quem entra no canal "criar sala" ganha uma sala
-- de voz própria, que a MABEL apaga quando fica vazia.

CREATE TABLE IF NOT EXISTS temp_voice_configs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Canal de voz onde a pessoa entra para criar a sala.
  hub_channel_id TEXT NOT NULL UNIQUE
    CHECK (hub_channel_id ~ '^[0-9]{17,20}$'),

  -- Categoria das salas criadas (NULL = a mesma do canal de criar).
  category_id TEXT
    CHECK (category_id IS NULL OR category_id ~ '^[0-9]{17,20}$'),

  -- {nome} vira o nome de quem criou.
  name_template TEXT NOT NULL DEFAULT 'Sala de {nome}'
    CHECK (char_length(btrim(name_template)) BETWEEN 1 AND 90),

  -- 0 = sem limite de pessoas.
  user_limit INTEGER NOT NULL DEFAULT 0
    CHECK (user_limit BETWEEN 0 AND 99),

  enabled BOOLEAN NOT NULL DEFAULT TRUE,

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  created_by TEXT NOT NULL
    CHECK (created_by ~ '^[0-9]{17,20}$'),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (guild_id, id)
);

CREATE INDEX IF NOT EXISTS temp_voice_configs_guild_idx
  ON temp_voice_configs (guild_id, id);

-- Salas que a MABEL criou e ainda existem.
CREATE TABLE IF NOT EXISTS temp_voice_channels (
  channel_id TEXT PRIMARY KEY
    CHECK (channel_id ~ '^[0-9]{17,20}$'),

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Apagar a configuração não apaga as salas abertas; elas somem quando esvaziarem.
  config_id BIGINT,

  owner_id TEXT NOT NULL
    CHECK (owner_id ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS temp_voice_channels_guild_idx
  ON temp_voice_channels (guild_id);

-- Controles das salas (painel com botões e /sala).
-- room_panel: manda os botões no chat de cada sala criada.
-- panel_*: painel fixo publicado pelo site num canal de texto.
ALTER TABLE temp_voice_configs
  ADD COLUMN IF NOT EXISTS room_panel BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE temp_voice_configs
  ADD COLUMN IF NOT EXISTS panel_channel_id TEXT
    CHECK (panel_channel_id IS NULL OR panel_channel_id ~ '^[0-9]{17,20}$');
ALTER TABLE temp_voice_configs
  ADD COLUMN IF NOT EXISTS panel_message_id TEXT
    CHECK (panel_message_id IS NULL OR panel_message_id ~ '^[0-9]{17,20}$');

-- Estado de cada sala aberta (para refazer as permissões certas).
ALTER TABLE temp_voice_channels
  ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE temp_voice_channels
  ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- Tipos de configuração (site e /configurar):
--   padrao   → quem entra no canal de criar ganha uma sala (permissões da categoria);
--   clonar   → igual, mas a sala copia permissões, áudio e limite do canal de criar;
--   dinamico → sem canal de criar: a MABEL sempre deixa uma sala vazia na categoria,
--              quem entra vira dono e outra sala vazia aparece.
ALTER TABLE temp_voice_configs
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'padrao'
    CHECK (mode IN ('padrao', 'clonar', 'dinamico'));
ALTER TABLE temp_voice_configs
  ALTER COLUMN hub_channel_id DROP NOT NULL;

DO $$
BEGIN
  ALTER TABLE temp_voice_configs
    ADD CONSTRAINT temp_voice_configs_mode_hub
    CHECK (
      (mode = 'dinamico' AND hub_channel_id IS NULL AND category_id IS NOT NULL)
      OR (mode <> 'dinamico' AND hub_channel_id IS NOT NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Sala dinâmica vazia ainda não tem dono.
ALTER TABLE temp_voice_channels
  ALTER COLUMN owner_id DROP NOT NULL;
-- Número da sala dentro da configuração ({seq} no nome).
ALTER TABLE temp_voice_channels
  ADD COLUMN IF NOT EXISTS seq INTEGER
    CHECK (seq IS NULL OR seq BETWEEN 1 AND 999);
