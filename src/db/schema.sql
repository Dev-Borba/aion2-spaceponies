CREATE TABLE IF NOT EXISTS guild_config (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT,
  role_id TEXT,

  lead_minutes INTEGER NOT NULL DEFAULT 10
    CHECK (
      lead_minutes BETWEEN 0 AND 120
    ),

  enabled BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL,

  name TEXT NOT NULL
    CHECK (
      length(name) BETWEEN 1 AND 100
    ),

  category TEXT NOT NULL
    CHECK (
      category IN (
        'worldboss',
        'abismo',
        'shugo',
        'outro'
      )
    ),

  weekdays INTEGER[] NOT NULL,
  local_time TEXT NOT NULL,

  timezone TEXT NOT NULL DEFAULT
    'America/Sao_Paulo',

  region TEXT NOT NULL DEFAULT 'SA'
    CHECK (
      region = 'SA'
    ),

  source TEXT,
  evidence TEXT,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS events_guild
  ON events (guild_id);

CREATE TABLE IF NOT EXISTS deliveries (
  event_id BIGINT
    REFERENCES events (id)
    ON DELETE CASCADE,

  occurrence TIMESTAMPTZ NOT NULL,
  lead_minutes INTEGER NOT NULL,

  state TEXT NOT NULL
    CHECK (
      state IN (
        'claimed',
        'sent',
        'failed',
        'uncertain'
      )
    ),

  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  message_id TEXT,
  error TEXT,

  PRIMARY KEY (
    event_id,
    occurrence,
    lead_minutes
  )
);

CREATE TABLE IF NOT EXISTS audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail JSONB NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Consulta do histórico por servidor,
-- com os registros mais recentes primeiro.
CREATE INDEX IF NOT EXISTS audit_guild_id_idx
  ON audit (guild_id, id DESC);