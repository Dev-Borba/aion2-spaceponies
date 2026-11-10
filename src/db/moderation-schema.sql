-- Regras de moderação configuradas pelo dashboard.
-- A execução das ações no Discord será integrada depois.

CREATE TABLE IF NOT EXISTS moderation_rules (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  name TEXT NOT NULL
    CHECK (
      char_length(btrim(name)) BETWEEN 1 AND 100
      AND name = btrim(name)
    ),

  -- Tipos de regra:
  -- message_spam   = excesso de mensagens em um intervalo
  -- mention_spam   = excesso de menções em uma mensagem
  -- invite_links   = convites para outros servidores
  -- external_links = links externos

  rule_type TEXT NOT NULL
    CHECK (
      rule_type IN (
        'message_spam',
        'mention_spam',
        'invite_links',
        'external_links'
      )
    ),

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  -- Ação prevista para a futura integração.
  -- Nenhuma ação é executada somente por salvar esta tabela.
  --
  -- warn    = advertir
  -- delete  = excluir a mensagem
  -- timeout = aplicar castigo temporário

  action TEXT NOT NULL DEFAULT 'warn'
    CHECK (
      action IN (
        'warn',
        'delete',
        'timeout'
      )
    ),

  -- Duração do castigo, quando a ação for timeout.
  -- Limite: 28 dias.

  timeout_seconds INTEGER,

  -- Quantidade de mensagens para a regra de spam.
  message_limit SMALLINT,

  -- Intervalo de observação do spam, em segundos.
  window_seconds SMALLINT,

  -- Quantidade de menções para a regra de menções.
  mention_limit SMALLINT,

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  created_by TEXT NOT NULL
    CHECK (created_by ~ '^[0-9]{17,20}$'),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (guild_id, id),

  CONSTRAINT moderation_rules_timeout_settings
    CHECK (
      (
        action = 'timeout'
        AND timeout_seconds IS NOT NULL
        AND timeout_seconds BETWEEN 60 AND 2419200
      )
      OR
      (
        action <> 'timeout'
        AND timeout_seconds IS NULL
      )
    ),

  CONSTRAINT moderation_rules_message_spam_settings
    CHECK (
      (
        rule_type = 'message_spam'
        AND message_limit IS NOT NULL
        AND message_limit BETWEEN 2 AND 100
        AND window_seconds IS NOT NULL
        AND window_seconds BETWEEN 1 AND 300
      )
      OR
      (
        rule_type <> 'message_spam'
        AND message_limit IS NULL
        AND window_seconds IS NULL
      )
    ),

  CONSTRAINT moderation_rules_mention_spam_settings
    CHECK (
      (
        rule_type = 'mention_spam'
        AND mention_limit IS NOT NULL
        AND mention_limit BETWEEN 2 AND 100
      )
      OR
      (
        rule_type <> 'mention_spam'
        AND mention_limit IS NULL
      )
    )
);

-- Exceções de cada regra.
-- Um canal ou cargo pode aparecer em várias regras.

CREATE TABLE IF NOT EXISTS moderation_rule_exemptions (
  guild_id TEXT NOT NULL,

  rule_id BIGINT NOT NULL,

  target_type TEXT NOT NULL
    CHECK (
      target_type IN (
        'channel',
        'role'
      )
    ),

  target_id TEXT NOT NULL
    CHECK (target_id ~ '^[0-9]{17,20}$'),

  PRIMARY KEY (
    guild_id,
    rule_id,
    target_type,
    target_id
  ),

  FOREIGN KEY (guild_id, rule_id)
    REFERENCES moderation_rules (guild_id, id)
    ON DELETE CASCADE,

  -- O cargo @everyone não pode ser uma exceção,
  -- pois isso faria a regra ignorar todos os membros.

  CONSTRAINT moderation_rule_exemptions_everyone
    CHECK (
      target_type <> 'role'
      OR target_id <> guild_id
    )
);

-- Listagem por servidor, das regras mais recentes
-- para as mais antigas.

CREATE INDEX IF NOT EXISTS moderation_rules_guild_id_idx
  ON moderation_rules (
    guild_id,
    id DESC
  );