-- Configuração da mensagem de saída.
-- Cada servidor pode ter somente uma configuração.
--
-- A tabela começa vazia.
-- Nenhuma configuração é criada automaticamente.

CREATE TABLE IF NOT EXISTS leave_settings (
  guild_id TEXT PRIMARY KEY
    CHECK (
      guild_id ~ '^[0-9]{17,20}$'
    ),

  -- Diferencia uma configuração salva de uma excluída.
  -- Uma configuração desativada continua existindo.
  configured BOOLEAN NOT NULL DEFAULT TRUE,

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  channel_id TEXT
    CHECK (
      channel_id IS NULL
      OR channel_id ~ '^[0-9]{17,20}$'
    ),

  message_content TEXT NOT NULL DEFAULT ''
    CHECK (
      char_length(message_content) <= 2000
    ),

  embed_enabled BOOLEAN NOT NULL DEFAULT TRUE,

  embed_color INTEGER NOT NULL DEFAULT 25600
    CHECK (
      embed_color BETWEEN 0 AND 16777215
    ),

  embed_title TEXT NOT NULL
    DEFAULT 'Até a próxima, {nome}!'
    CHECK (
      char_length(embed_title) <= 256
    ),

  embed_description TEXT NOT NULL
    DEFAULT
      '{nome} saiu do servidor. Agora somos {total_membros} membros.'
    CHECK (
      char_length(embed_description) <= 4096
    ),

  embed_footer TEXT NOT NULL DEFAULT ''
    CHECK (
      char_length(embed_footer) <= 2048
    ),

  image_url TEXT
    CHECK (
      image_url IS NULL
      OR (
        char_length(image_url) BETWEEN 9 AND 2048
        AND image_url = btrim(image_url)
        AND image_url ~ '^https://'
      )
    ),

  thumbnail_url TEXT
    CHECK (
      thumbnail_url IS NULL
      OR (
        char_length(thumbnail_url) BETWEEN 9 AND 2048
        AND thumbnail_url = btrim(thumbnail_url)
        AND thumbnail_url ~ '^https://'
      )
    ),

  show_member_avatar BOOLEAN NOT NULL DEFAULT TRUE,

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

  -- Ao excluir, a configuração fica indisponível
  -- e sem canal de envio.
  --
  -- A revisão será preservada para impedir que
  -- uma edição antiga restaure dados excluídos.
  CONSTRAINT leave_unconfigured_settings
    CHECK (
      configured
      OR (
        NOT enabled
        AND channel_id IS NULL
      )
    ),

  CONSTRAINT leave_channel_required
    CHECK (
      NOT enabled
      OR channel_id IS NOT NULL
    ),

  -- Uma mensagem ativada precisa ter conteúdo.
  CONSTRAINT leave_message_required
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

  CONSTRAINT leave_embed_total_length
    CHECK (
      char_length(embed_title)
      + char_length(embed_description)
      + char_length(embed_footer)
      <= 6000
    )
);