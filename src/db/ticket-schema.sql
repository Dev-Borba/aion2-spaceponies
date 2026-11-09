-- Painéis de atendimento configurados pelo dashboard.
CREATE TABLE IF NOT EXISTS ticket_panels (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Nome interno apresentado no dashboard.
  name TEXT NOT NULL
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),

  -- Conteúdo da mensagem.
  title TEXT NOT NULL DEFAULT 'Central de atendimento'
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 256),

  description TEXT NOT NULL DEFAULT
    'Escolha abaixo o tipo de atendimento que você precisa.'
    CHECK (char_length(description) <= 4096),

  embed_color INTEGER NOT NULL DEFAULT 25600
    CHECK (embed_color BETWEEN 0 AND 16777215),

  -- Canal escolhido para a futura publicação.
  publish_channel_id TEXT
    CHECK (publish_channel_id ~ '^[0-9]{17,20}$'),

  -- Categoria dos futuros canais privados.
  ticket_category_id TEXT
    CHECK (ticket_category_id ~ '^[0-9]{17,20}$'),

  -- Cargo da equipe de atendimento.
  staff_role_id TEXT
    CHECK (
      staff_role_id ~ '^[0-9]{17,20}$'
      AND staff_role_id <> guild_id
    ),

  state TEXT NOT NULL DEFAULT 'draft'
    CHECK (state IN ('draft', 'published', 'archived')),

  -- Localização de uma publicação efetiva.
  published_channel_id TEXT
    CHECK (published_channel_id ~ '^[0-9]{17,20}$'),

  published_message_id TEXT UNIQUE
    CHECK (published_message_id ~ '^[0-9]{17,20}$'),

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  created_by TEXT NOT NULL
    CHECK (created_by ~ '^[0-9]{17,20}$'),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (guild_id, id),

  CONSTRAINT ticket_panel_publication_pair
    CHECK (
      (published_channel_id IS NULL) =
      (published_message_id IS NULL)
    ),

  CONSTRAINT ticket_panel_published_settings
    CHECK (
      state <> 'published'
      OR (
        publish_channel_id IS NOT NULL
        AND ticket_category_id IS NOT NULL
        AND staff_role_id IS NOT NULL
        AND published_message_id IS NOT NULL
      )
    )
);

-- Até cinco opções de atendimento por painel.
CREATE TABLE IF NOT EXISTS ticket_panel_options (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL,
  panel_id BIGINT NOT NULL,

  position SMALLINT NOT NULL
    CHECK (position BETWEEN 1 AND 5),

  label TEXT NOT NULL
    CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),

  -- Identificador estável da opção.
  UNIQUE (guild_id, panel_id, id),

  UNIQUE (guild_id, panel_id, position)
    DEFERRABLE INITIALLY IMMEDIATE,

  FOREIGN KEY (guild_id, panel_id)
    REFERENCES ticket_panels (guild_id, id)
    ON DELETE CASCADE
);

-- Emoji padrão ou personalizado.
-- NULL representa um botão sem emoji.
ALTER TABLE ticket_panel_options
  ADD COLUMN IF NOT EXISTS emoji TEXT
    CONSTRAINT ticket_panel_options_emoji_length
    CHECK (
      emoji IS NULL
      OR (
        char_length(emoji) BETWEEN 1 AND 128
        AND emoji = btrim(emoji)
      )
    );

-- Estilo do botão:
-- 1 = Azul
-- 2 = Cinza
-- 3 = Verde
-- 4 = Vermelho
--
-- As opções existentes recebem o estilo azul.
ALTER TABLE ticket_panel_options
  ADD COLUMN IF NOT EXISTS button_style SMALLINT
    NOT NULL DEFAULT 1
    CONSTRAINT ticket_panel_options_button_style
    CHECK (button_style BETWEEN 1 AND 4);

-- Imagem principal da embed.
ALTER TABLE ticket_panels
  ADD COLUMN IF NOT EXISTS embed_image_url TEXT
    CONSTRAINT ticket_panels_embed_image_url
    CHECK (
      embed_image_url IS NULL
      OR (
        char_length(embed_image_url) BETWEEN 1 AND 2048
        AND embed_image_url = btrim(embed_image_url)
        AND embed_image_url ~ '^https://'
      )
    );

-- Miniatura da embed.
ALTER TABLE ticket_panels
  ADD COLUMN IF NOT EXISTS embed_thumbnail_url TEXT
    CONSTRAINT ticket_panels_embed_thumbnail_url
    CHECK (
      embed_thumbnail_url IS NULL
      OR (
        char_length(embed_thumbnail_url) BETWEEN 1 AND 2048
        AND embed_thumbnail_url = btrim(embed_thumbnail_url)
        AND embed_thumbnail_url ~ '^https://'
      )
    );

-- Texto do rodapé.
ALTER TABLE ticket_panels
  ADD COLUMN IF NOT EXISTS embed_footer_text TEXT
    CONSTRAINT ticket_panels_embed_footer_text
    CHECK (
      embed_footer_text IS NULL
      OR (
        char_length(btrim(embed_footer_text))
          BETWEEN 1 AND 2048
      )
    );

-- Ícone opcional do rodapé.
ALTER TABLE ticket_panels
  ADD COLUMN IF NOT EXISTS embed_footer_icon_url TEXT
    CONSTRAINT ticket_panels_embed_footer_icon_url
    CHECK (
      embed_footer_icon_url IS NULL
      OR (
        char_length(embed_footer_icon_url) BETWEEN 1 AND 2048
        AND embed_footer_icon_url = btrim(embed_footer_icon_url)
        AND embed_footer_icon_url ~ '^https://'
      )
    );

CREATE INDEX IF NOT EXISTS ticket_panels_guild_updated_idx
  ON ticket_panels (
    guild_id,
    updated_at DESC,
    id DESC
  );