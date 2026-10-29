-- Cargos de função configurados para cada servidor.
CREATE TABLE IF NOT EXISTS pt_settings (
  guild_id TEXT PRIMARY KEY
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  tank_role_id TEXT NOT NULL
    CHECK (tank_role_id ~ '^[0-9]{17,20}$'),

  healer_role_id TEXT NOT NULL
    CHECK (healer_role_id ~ '^[0-9]{17,20}$'),

  dps_role_id TEXT NOT NULL
    CHECK (dps_role_id ~ '^[0-9]{17,20}$'),

  updated_by TEXT NOT NULL
    CHECK (updated_by ~ '^[0-9]{17,20}$'),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CHECK (
    tank_role_id <> healer_role_id
    AND tank_role_id <> dps_role_id
    AND healer_role_id <> dps_role_id
  ),

  CHECK (
    guild_id <> tank_role_id
    AND guild_id <> healer_role_id
    AND guild_id <> dps_role_id
  )
);

-- Grupos criados pelos membros.
CREATE TABLE IF NOT EXISTS pt_parties (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  channel_id TEXT NOT NULL
    CHECK (channel_id ~ '^[0-9]{17,20}$'),

  message_id TEXT UNIQUE
    CHECK (
      message_id IS NULL
      OR message_id ~ '^[0-9]{17,20}$'
    ),

  leader_id TEXT NOT NULL
    CHECK (leader_id ~ '^[0-9]{17,20}$'),

  dungeon TEXT NOT NULL
    CHECK (char_length(dungeon) BETWEEN 1 AND 100),

  description TEXT NOT NULL DEFAULT ''
    CHECK (char_length(description) <= 1000),

  -- NULL representa uma PT sem horário agendado.
  starts_at TIMESTAMPTZ,

  state TEXT NOT NULL DEFAULT 'forming'
    CHECK (
      state IN ('forming', 'full', 'closed', 'cancelled')
    ),

  -- Guarda os cargos usados na criação da PT.
  -- Alterar a configuração não muda os cargos de grupos existentes.
  tank_role_id TEXT NOT NULL
    CHECK (tank_role_id ~ '^[0-9]{17,20}$'),

  healer_role_id TEXT NOT NULL
    CHECK (healer_role_id ~ '^[0-9]{17,20}$'),

  dps_role_id TEXT NOT NULL
    CHECK (dps_role_id ~ '^[0-9]{17,20}$'),

  revision INTEGER NOT NULL DEFAULT 1
    CHECK (revision >= 1),

  -- Controle do aviso de grupo completo.
  ready_notice_state TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      ready_notice_state IN (
        'pending',
        'claimed',
        'sent',
        'failed',
        'uncertain'
      )
    ),

  ready_notice_message_id TEXT
    CHECK (
      ready_notice_message_id IS NULL
      OR ready_notice_message_id ~ '^[0-9]{17,20}$'
    ),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (id, guild_id),

  CHECK (
    tank_role_id <> healer_role_id
    AND tank_role_id <> dps_role_id
    AND healer_role_id <> dps_role_id
  ),

  CHECK (
    guild_id <> tank_role_id
    AND guild_id <> healer_role_id
    AND guild_id <> dps_role_id
  )
);

-- Inscrições nas vagas da PT.
CREATE TABLE IF NOT EXISTS pt_members (
  party_id BIGINT NOT NULL,
  guild_id TEXT NOT NULL,

  user_id TEXT NOT NULL
    CHECK (user_id ~ '^[0-9]{17,20}$'),

  slot SMALLINT NOT NULL,

  party_role TEXT NOT NULL
    CHECK (party_role IN ('tank', 'healer', 'dps')),

  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (party_id, slot),

  -- Uma pessoa ocupa apenas uma vaga na mesma PT.
  UNIQUE (party_id, user_id),

  FOREIGN KEY (party_id, guild_id)
    REFERENCES pt_parties (id, guild_id)
    ON DELETE CASCADE,

  -- A composição fica limitada pelo próprio banco.
  CHECK (
    (slot = 1 AND party_role = 'tank')
    OR (slot = 2 AND party_role = 'healer')
    OR (slot BETWEEN 3 AND 5 AND party_role = 'dps')
  )
);

-- Facilita consultar as PTs em formação de um servidor.
CREATE INDEX IF NOT EXISTS pt_parties_active_guild_idx
  ON pt_parties (guild_id, created_at DESC)
  WHERE state IN ('forming', 'full');