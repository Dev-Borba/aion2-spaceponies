-- Anúncios preparados pelo dashboard.
-- Nesta etapa, serão usados somente como rascunhos.
CREATE TABLE IF NOT EXISTS announcements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Nome interno apresentado na lista do dashboard.
  name TEXT NOT NULL
    CHECK (
      char_length(btrim(name)) BETWEEN 1 AND 100
    ),

  -- Canal escolhido para uma futura publicação.
  -- Pode ficar vazio durante a edição do rascunho.
  publish_channel_id TEXT
    CHECK (
      publish_channel_id ~ '^[0-9]{17,20}$'
    ),

  -- Texto exibido fora da embed.
  message_content TEXT NOT NULL DEFAULT ''
    CHECK (
      char_length(message_content) <= 2000
    ),

  -- Permite preparar uma mensagem com ou sem embed.
  embed_enabled BOOLEAN NOT NULL DEFAULT TRUE,

  embed_title TEXT NOT NULL DEFAULT 'Novo anúncio'
    CHECK (
      char_length(embed_title) <= 256
    ),

  embed_description TEXT NOT NULL DEFAULT ''
    CHECK (
      char_length(embed_description) <= 4096
    ),

  embed_color INTEGER NOT NULL DEFAULT 25600
    CHECK (
      embed_color BETWEEN 0 AND 16777215
    ),

  -- Imagem principal da embed.
  embed_image_url TEXT
    CHECK (
      embed_image_url IS NULL
      OR (
        char_length(embed_image_url)
          BETWEEN 1 AND 2048
        AND embed_image_url = btrim(embed_image_url)
        AND embed_image_url
          ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  -- Miniatura da embed.
  embed_thumbnail_url TEXT
    CHECK (
      embed_thumbnail_url IS NULL
      OR (
        char_length(embed_thumbnail_url)
          BETWEEN 1 AND 2048
        AND embed_thumbnail_url =
          btrim(embed_thumbnail_url)
        AND embed_thumbnail_url
          ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  -- Rodapé opcional.
  embed_footer_text TEXT
    CHECK (
      embed_footer_text IS NULL
      OR (
        char_length(btrim(embed_footer_text))
          BETWEEN 1 AND 2048
      )
    ),

  -- Ícone opcional do rodapé.
  embed_footer_icon_url TEXT
    CHECK (
      embed_footer_icon_url IS NULL
      OR (
        char_length(embed_footer_icon_url)
          BETWEEN 1 AND 2048
        AND embed_footer_icon_url =
          btrim(embed_footer_icon_url)
        AND embed_footer_icon_url
          ~ '^https://[^[:space:][:cntrl:]]+$'
      )
    ),

  state TEXT NOT NULL DEFAULT 'draft'
    CHECK (
      state IN ('draft', 'published', 'archived')
    ),

  -- Reservados para a futura integração de publicação.
  -- Permanecem vazios enquanto o anúncio for rascunho.
  published_channel_id TEXT
    CHECK (
      published_channel_id ~ '^[0-9]{17,20}$'
    ),

  published_message_id TEXT UNIQUE
    CHECK (
      published_message_id ~ '^[0-9]{17,20}$'
    ),

  -- Controle de alterações feitas em sessões diferentes.
  revision INTEGER NOT NULL DEFAULT 1
    CHECK (
      revision >= 1
    ),

  created_by TEXT NOT NULL
    CHECK (
      created_by ~ '^[0-9]{17,20}$'
    ),

  updated_by TEXT NOT NULL
    CHECK (
      updated_by ~ '^[0-9]{17,20}$'
    ),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (guild_id, id),

  CONSTRAINT announcements_embed_text_limit
    CHECK (
      char_length(embed_title)
      + char_length(embed_description)
      + COALESCE(char_length(embed_footer_text), 0)
      <= 6000
    ),

  CONSTRAINT announcements_footer_icon_requires_text
    CHECK (
      embed_footer_icon_url IS NULL
      OR embed_footer_text IS NOT NULL
    ),

  CONSTRAINT announcements_publication_pair
    CHECK (
      (published_channel_id IS NULL) =
      (published_message_id IS NULL)
    ),

  CONSTRAINT announcements_published_settings
    CHECK (
      state <> 'published'
      OR (
        publish_channel_id IS NOT NULL
        AND published_message_id IS NOT NULL
        AND (
          char_length(btrim(message_content)) > 0
          OR (
            embed_enabled
            AND (
              char_length(btrim(embed_title)) > 0
              OR char_length(
                btrim(embed_description)
              ) > 0
              OR embed_image_url IS NOT NULL
              OR embed_thumbnail_url IS NOT NULL
            )
          )
        )
      )
    )
);

-- Listagem dos anúncios de cada servidor,
-- com os mais recentes primeiro.
CREATE INDEX IF NOT EXISTS announcements_guild_id_idx
  ON announcements (guild_id, id DESC);
-- Menção e agendamento (configurados no site).
-- O site publica na hora; os agendados o bot publica
-- (src/modules/discord/announcements/announcement-scheduler.js).
-- mention_role_id igual ao guild_id significa @everyone.
ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS mention_role_id TEXT
    CHECK (mention_role_id ~ '^[0-9]{17,20}$');

-- Rascunho com horário marcado = agendado.
ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

-- Tentativas seguidas que falharam por erro passageiro.
ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS send_attempts INTEGER NOT NULL DEFAULT 0
    CHECK (send_attempts >= 0);

-- Motivo da última falha ao publicar um agendado.
ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS last_error TEXT
    CHECK (char_length(last_error) <= 500);

CREATE INDEX IF NOT EXISTS announcements_scheduled_idx
  ON announcements (scheduled_at)
  WHERE state = 'draft' AND scheduled_at IS NOT NULL;
