-- Personalização dos embeds de alerta.
-- Cada servidor pode ter um modelo diferente para cada evento.

CREATE TABLE IF NOT EXISTS shugo_embed_templates (
  guild_id TEXT NOT NULL,
  event_id TEXT NOT NULL,

  -- Quando desativado, utiliza a aparência padrão do bot.
  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  color TEXT NOT NULL DEFAULT '#006400',

  title TEXT NOT NULL DEFAULT '{evento}',

  description TEXT NOT NULL DEFAULT
    '🔔 Prepare-se! {evento} começa {tempo_relativo}.',

  author_name TEXT NOT NULL DEFAULT 'Mabel • AION 2',

  footer_text TEXT NOT NULL DEFAULT
    'Cronograma previsto • Não confirma o evento ao vivo',

  thumbnail_url TEXT,
  image_url TEXT,

  -- Campos extras personalizados do embed.
  fields JSONB NOT NULL DEFAULT '[]'::jsonb,

  show_timestamp BOOLEAN NOT NULL DEFAULT TRUE,

  -- Permite identificar alterações no modelo.
  revision INTEGER NOT NULL DEFAULT 1,

  updated_by TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (guild_id, event_id),

  CONSTRAINT shugo_embed_guild_id_valid
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  CONSTRAINT shugo_embed_actor_id_valid
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  CONSTRAINT shugo_embed_event_id_valid
    CHECK (
      char_length(event_id) BETWEEN 1 AND 100
      AND event_id ~ '^[a-z0-9-]+$'
    ),

  CONSTRAINT shugo_embed_color_valid
    CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),

  CONSTRAINT shugo_embed_title_length
    CHECK (char_length(title) BETWEEN 1 AND 256),

  CONSTRAINT shugo_embed_description_length
    CHECK (char_length(description) <= 4096),

  CONSTRAINT shugo_embed_author_length
    CHECK (char_length(author_name) <= 256),

  CONSTRAINT shugo_embed_footer_length
    CHECK (char_length(footer_text) <= 2048),

  CONSTRAINT shugo_embed_thumbnail_valid
    CHECK (
      thumbnail_url IS NULL
      OR (
        char_length(thumbnail_url) <= 2048
        AND thumbnail_url ~ '^https://[^[:space:]]+$'
      )
    ),

  CONSTRAINT shugo_embed_image_valid
    CHECK (
      image_url IS NULL
      OR (
        char_length(image_url) <= 2048
        AND image_url ~ '^https://[^[:space:]]+$'
      )
    ),

  CONSTRAINT shugo_embed_fields_valid
    CHECK (
      CASE
        WHEN jsonb_typeof(fields) = 'array'
        THEN jsonb_array_length(fields) <= 25
        ELSE FALSE
      END
    ),

  CONSTRAINT shugo_embed_revision_valid
    CHECK (revision >= 1)
);