CREATE TABLE IF NOT EXISTS welcome_settings (
  guild_id TEXT PRIMARY KEY
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  channel_id TEXT
    CHECK (
      channel_id IS NULL
      OR channel_id ~ '^[0-9]{17,20}$'
    ),

  message_content TEXT NOT NULL
    DEFAULT '👋 {membro}'
    CHECK (char_length(message_content) <= 2000),

  embed_enabled BOOLEAN NOT NULL DEFAULT TRUE,

  embed_color INTEGER NOT NULL DEFAULT 25600
    CHECK (embed_color BETWEEN 0 AND 16777215),

  embed_title TEXT NOT NULL
    DEFAULT 'Bem-vindo(a) ao {servidor}!'
    CHECK (char_length(embed_title) <= 256),

  embed_description TEXT NOT NULL
    DEFAULT 'Olá, {membro}! Que bom ter você por aqui. Confira as regras e aproveite a comunidade.'
    CHECK (char_length(embed_description) <= 4096),

  embed_footer TEXT NOT NULL
    DEFAULT ''
    CHECK (char_length(embed_footer) <= 2048),

  image_url TEXT
    CHECK (
      image_url IS NULL
      OR (
        char_length(image_url) BETWEEN 9 AND 2048
        AND image_url LIKE 'https://%'
      )
    ),

  thumbnail_url TEXT
    CHECK (
      thumbnail_url IS NULL
      OR (
        char_length(thumbnail_url) BETWEEN 9 AND 2048
        AND thumbnail_url LIKE 'https://%'
      )
    ),

  show_member_avatar BOOLEAN NOT NULL DEFAULT TRUE,

  autorole_enabled BOOLEAN NOT NULL DEFAULT FALSE,

  autorole_id TEXT
    CHECK (
      autorole_id IS NULL
      OR (
        autorole_id ~ '^[0-9]{17,20}$'
        AND autorole_id <> guild_id
      )
    ),

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT welcome_channel_required
    CHECK (
      NOT enabled
      OR channel_id IS NOT NULL
    ),

  CONSTRAINT welcome_autorole_required
    CHECK (
      NOT autorole_enabled
      OR autorole_id IS NOT NULL
    ),

  CONSTRAINT welcome_message_required
    CHECK (
      NOT enabled
      OR char_length(btrim(message_content)) > 0
      OR (
        embed_enabled
        AND (
          char_length(btrim(embed_title)) > 0
          OR char_length(btrim(embed_description)) > 0
        )
      )
    ),

  CONSTRAINT welcome_embed_total_length
    CHECK (
      char_length(embed_title)
      + char_length(embed_description)
      + char_length(embed_footer)
      <= 6000
    )
);

-- Cada módulo possui seu próprio estado de criação.
-- Uma configuração pode existir e continuar desativada.
--
-- A migração reconhece configurações antigas pelos
-- destinos escolhidos, pela ativação ou pela personalização.
-- Valores padrão, sozinhos, não representam uma criação.
--
-- A identificação dos dados antigos acontece somente
-- quando cada coluna é adicionada pela primeira vez.

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'welcome_settings'::regclass
      AND attname = 'welcome_created'
      AND NOT attisdropped
  ) THEN
    ALTER TABLE welcome_settings
      ADD COLUMN welcome_created BOOLEAN
        NOT NULL DEFAULT FALSE;

    UPDATE welcome_settings
    SET welcome_created = TRUE
    WHERE
      enabled
      OR channel_id IS NOT NULL
      OR message_content IS DISTINCT FROM '👋 {membro}'
      OR embed_enabled IS DISTINCT FROM TRUE
      OR embed_color IS DISTINCT FROM 25600
      OR embed_title IS DISTINCT FROM
        'Bem-vindo(a) ao {servidor}!'
      OR embed_description IS DISTINCT FROM
        'Olá, {membro}! Que bom ter você por aqui. Confira as regras e aproveite a comunidade.'
      OR embed_footer IS DISTINCT FROM ''
      OR image_url IS NOT NULL
      OR thumbnail_url IS NOT NULL
      OR show_member_avatar IS DISTINCT FROM TRUE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'welcome_settings'::regclass
      AND attname = 'autorole_created'
      AND NOT attisdropped
  ) THEN
    ALTER TABLE welcome_settings
      ADD COLUMN autorole_created BOOLEAN
        NOT NULL DEFAULT FALSE;

    UPDATE welcome_settings
    SET autorole_created = TRUE
    WHERE
      autorole_enabled
      OR autorole_id IS NOT NULL;
  END IF;
END;
$migration$;