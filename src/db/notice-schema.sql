-- Avisos para a administração: quando a MABEL não consegue fazer algo
-- (falta de permissão, canal apagado, envio que falhou), ela anota aqui
-- e, se configurado, manda no canal de avisos.

CREATE TABLE IF NOT EXISTS bot_notice_settings (
  guild_id TEXT PRIMARY KEY
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  enabled BOOLEAN NOT NULL DEFAULT TRUE,

  channel_id TEXT
    CHECK (channel_id IS NULL OR channel_id ~ '^[0-9]{17,20}$'),

  -- Cargo mencionado junto com o aviso (opcional).
  mention_role_id TEXT
    CHECK (mention_role_id IS NULL OR mention_role_id ~ '^[0-9]{17,20}$'),

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT bot_notice_settings_everyone
    CHECK (mention_role_id IS NULL OR mention_role_id <> guild_id)
);

CREATE TABLE IF NOT EXISTS bot_notices (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Área da MABEL (logs, moderation, tickets...).
  area TEXT NOT NULL
    CHECK (char_length(area) BETWEEN 1 AND 40),

  title TEXT NOT NULL
    CHECK (char_length(title) BETWEEN 1 AND 200),

  message TEXT NOT NULL
    CHECK (char_length(message) BETWEEN 1 AND 2000),

  -- Se chegou ao canal de avisos.
  delivered BOOLEAN NOT NULL DEFAULT FALSE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bot_notices_guild_idx
  ON bot_notices (guild_id, id DESC);
