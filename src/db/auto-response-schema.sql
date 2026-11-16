-- Respostas automáticas configuradas pelo dashboard.
-- Um servidor pode ter várias respostas.
-- Nenhuma configuração é criada automaticamente.

CREATE TABLE IF NOT EXISTS auto_responses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (
      guild_id ~ '^[0-9]{17,20}$'
    ),

  -- Nome interno apresentado no dashboard.
  name TEXT NOT NULL
    CHECK (
      char_length(btrim(name)) BETWEEN 1 AND 100
    ),

  -- Configuração inicialmente desativada.
  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  -- Palavra ou frase que acionará a resposta.
  trigger_text TEXT NOT NULL
    CHECK (
      char_length(btrim(trigger_text))
        BETWEEN 1 AND 200
    ),

  -- exact: a mensagem inteira corresponde ao gatilho.
  -- contains: a mensagem contém o gatilho.
  match_type TEXT NOT NULL DEFAULT 'exact'
    CHECK (
      match_type IN (
        'exact',
        'contains'
      )
    ),

  -- Define se diferencia maiúsculas e minúsculas.
  case_sensitive BOOLEAN NOT NULL DEFAULT FALSE,

  -- NULL permite os canais elegíveis do servidor.
  -- Um ID restringe o gatilho ao canal escolhido.
  channel_id TEXT
    CHECK (
      channel_id ~ '^[0-9]{17,20}$'
    ),

  -- Texto que a Mabel enviará.
  response_content TEXT NOT NULL
    CHECK (
      char_length(response_content) <= 2000
      AND char_length(btrim(response_content)) >= 1
    ),

  -- TRUE: responder diretamente à mensagem.
  -- FALSE: enviar uma nova mensagem no mesmo canal.
  reply_to_message BOOLEAN NOT NULL DEFAULT FALSE,

  -- Intervalo mínimo, em segundos, por usuário
  -- para esta resposta automática.
  cooldown_seconds INTEGER NOT NULL DEFAULT 30
    CHECK (
      cooldown_seconds BETWEEN 5 AND 86400
    ),

  -- Controle de alterações simultâneas.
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

  UNIQUE (
    guild_id,
    id
  )
);

-- Listagem e paginação das respostas por servidor.
CREATE INDEX IF NOT EXISTS auto_responses_guild_id_idx
  ON auto_responses (
    guild_id,
    id DESC
  );