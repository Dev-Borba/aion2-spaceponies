-- Painéis de cargos configurados pelo dashboard.
CREATE TABLE IF NOT EXISTS role_panels (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Nome interno apresentado no dashboard.
  name TEXT NOT NULL
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),

  -- Conteúdo da mensagem.
  title TEXT NOT NULL DEFAULT 'Escolha seus cargos'
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 256),

  description TEXT NOT NULL DEFAULT
    'Use os botões abaixo para escolher seus cargos.'
    CHECK (char_length(description) <= 4096),

  embed_color INTEGER NOT NULL DEFAULT 25600
    CHECK (embed_color BETWEEN 0 AND 16777215),

  embed_image_url TEXT
    CHECK (
      embed_image_url IS NULL
      OR (
        char_length(embed_image_url) BETWEEN 1 AND 2048
        AND embed_image_url = btrim(embed_image_url)
        AND embed_image_url ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  embed_thumbnail_url TEXT
    CHECK (
      embed_thumbnail_url IS NULL
      OR (
        char_length(embed_thumbnail_url) BETWEEN 1 AND 2048
        AND embed_thumbnail_url = btrim(embed_thumbnail_url)
        AND embed_thumbnail_url ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  embed_footer_text TEXT
    CHECK (
      embed_footer_text IS NULL
      OR (
        char_length(btrim(embed_footer_text))
          BETWEEN 1 AND 2048
      )
    ),

  embed_footer_icon_url TEXT
    CHECK (
      embed_footer_icon_url IS NULL
      OR (
        char_length(embed_footer_icon_url) BETWEEN 1 AND 2048
        AND embed_footer_icon_url = btrim(embed_footer_icon_url)
        AND embed_footer_icon_url ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  -- Canal escolhido para uma futura publicação.
  publish_channel_id TEXT
    CHECK (publish_channel_id ~ '^[0-9]{17,20}$'),

  -- multiple: permite escolher vários cargos deste painel.
  -- single: permite escolher somente um cargo deste painel.
  selection_mode TEXT NOT NULL DEFAULT 'multiple'
    CHECK (selection_mode IN ('multiple', 'single')),

  -- Define se clicar novamente poderá remover o cargo.
  allow_removal BOOLEAN NOT NULL DEFAULT TRUE,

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

  CONSTRAINT role_panels_embed_text_limit
    CHECK (
      char_length(title)
      + char_length(description)
      + COALESCE(char_length(embed_footer_text), 0)
      <= 6000
    ),

  CONSTRAINT role_panels_footer_icon_requires_text
    CHECK (
      embed_footer_icon_url IS NULL
      OR embed_footer_text IS NOT NULL
    ),

  CONSTRAINT role_panels_publication_pair
    CHECK (
      (published_channel_id IS NULL) =
      (published_message_id IS NULL)
    ),

  CONSTRAINT role_panels_published_settings
    CHECK (
      state <> 'published'
      OR (
        publish_channel_id IS NOT NULL
        AND published_message_id IS NOT NULL
      )
    )
);

-- Primeira versão: até cinco botões por painel.
CREATE TABLE IF NOT EXISTS role_panel_options (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL,
  panel_id BIGINT NOT NULL,

  position SMALLINT NOT NULL
    CHECK (position BETWEEN 1 AND 5),

  label TEXT NOT NULL
    CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),

  -- Emoji padrão ou personalizado.
  -- NULL representa um botão sem emoji.
  emoji TEXT
    CHECK (
      emoji IS NULL
      OR (
        char_length(emoji) BETWEEN 1 AND 128
        AND emoji = btrim(emoji)
      )
    ),

  -- 1 = Azul
  -- 2 = Cinza
  -- 3 = Verde
  -- 4 = Vermelho
  button_style SMALLINT NOT NULL DEFAULT 1
    CHECK (button_style BETWEEN 1 AND 4),

  -- Cargo associado ao botão.
  -- Pode ficar vazio enquanto o painel for rascunho.
  role_id TEXT
    CHECK (
      role_id ~ '^[0-9]{17,20}$'
      AND role_id <> guild_id
    ),

  -- Identificador estável do botão.
  UNIQUE (guild_id, panel_id, id),

  CONSTRAINT role_panel_options_position_unique
    UNIQUE (guild_id, panel_id, position)
    DEFERRABLE INITIALLY IMMEDIATE,

  -- Evita associar o mesmo cargo a dois botões do painel.
  CONSTRAINT role_panel_options_role_unique
    UNIQUE (guild_id, panel_id, role_id)
    DEFERRABLE INITIALLY IMMEDIATE,

  FOREIGN KEY (guild_id, panel_id)
    REFERENCES role_panels (guild_id, id)
    ON DELETE CASCADE
);

-- Listagem por servidor, com os painéis mais recentes primeiro.
CREATE INDEX IF NOT EXISTS role_panels_guild_id_idx
  ON role_panels (guild_id, id DESC);