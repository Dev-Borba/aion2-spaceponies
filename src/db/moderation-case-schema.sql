-- Casos de moderação.
--
-- Nesta etapa, o dashboard trabalhará somente com rascunhos.
-- Os estados applied e revoked ficam preparados para
-- a futura integração com o Discord.

CREATE TABLE IF NOT EXISTS moderation_cases (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (
      guild_id ~ '^[0-9]{17,20}$'
    ),

  -- Membro ao qual o caso se refere.
  target_user_id TEXT NOT NULL
    CHECK (
      target_user_id ~ '^[0-9]{17,20}$'
    ),

  -- Ação prevista:
  -- warn    = advertência
  -- timeout = castigo temporário
  -- kick    = expulsão
  -- ban     = banimento
  -- unban   = remoção de banimento

  action TEXT NOT NULL
    CHECK (
      action IN (
        'warn',
        'timeout',
        'kick',
        'ban',
        'unban'
      )
    ),

  reason TEXT NOT NULL
    CHECK (
      char_length(btrim(reason)) BETWEEN 1 AND 2000
      AND reason = btrim(reason)
    ),

  -- Usado somente quando a ação for timeout.
  timeout_seconds INTEGER,

  -- draft   = rascunho, sem ação aplicada
  -- applied = ação aplicada pela futura integração
  -- revoked = caso aplicado posteriormente revogado

  state TEXT NOT NULL DEFAULT 'draft'
    CHECK (
      state IN (
        'draft',
        'applied',
        'revoked'
      )
    ),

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

  -- Preenchidos somente após a aplicação efetiva.
  applied_by TEXT
    CHECK (
      applied_by ~ '^[0-9]{17,20}$'
    ),

  applied_at TIMESTAMPTZ,

  -- Revogar um caso não desfaz automaticamente uma ação
  -- no Discord. Esse comportamento será tratado
  -- explicitamente na futura integração.

  revoked_by TEXT
    CHECK (
      revoked_by ~ '^[0-9]{17,20}$'
    ),

  revoked_at TIMESTAMPTZ,

  revocation_reason TEXT
    CHECK (
      revocation_reason IS NULL
      OR (
        char_length(btrim(revocation_reason))
          BETWEEN 1 AND 2000
        AND revocation_reason = btrim(revocation_reason)
      )
    ),

  UNIQUE (
    guild_id,
    id
  ),

  CONSTRAINT moderation_cases_timeout_settings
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

  CONSTRAINT moderation_cases_application_state
    CHECK (
      (
        state = 'draft'
        AND applied_by IS NULL
        AND applied_at IS NULL
      )
      OR
      (
        state IN ('applied', 'revoked')
        AND applied_by IS NOT NULL
        AND applied_at IS NOT NULL
      )
    ),

  CONSTRAINT moderation_cases_revocation_state
    CHECK (
      (
        state <> 'revoked'
        AND revoked_by IS NULL
        AND revoked_at IS NULL
        AND revocation_reason IS NULL
      )
      OR
      (
        state = 'revoked'
        AND revoked_by IS NOT NULL
        AND revoked_at IS NOT NULL
        AND revocation_reason IS NOT NULL
      )
    )
);

-- Listagem dos casos do servidor.

CREATE INDEX IF NOT EXISTS moderation_cases_guild_id_idx
  ON moderation_cases (
    guild_id,
    id DESC
  );

-- Histórico de um membro dentro do servidor.

CREATE INDEX IF NOT EXISTS moderation_cases_guild_target_id_idx
  ON moderation_cases (
    guild_id,
    target_user_id,
    id DESC
  );