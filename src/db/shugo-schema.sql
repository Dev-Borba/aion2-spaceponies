-- Configuração de alertas por servidor e evento.
CREATE TABLE IF NOT EXISTS shugo_alert_settings (
  guild_id TEXT NOT NULL,
  event_id TEXT NOT NULL,

  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  channel_id TEXT,
  role_id TEXT,

  lead_minutes INTEGER NOT NULL DEFAULT 10
    CHECK (lead_minutes BETWEEN 0 AND 120),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (guild_id, event_id),

  CHECK (
    NOT enabled OR channel_id IS NOT NULL
  )
);

-- Último cronograma validado recebido da fonte.
CREATE TABLE IF NOT EXISTS shugo_schedule_cache (
  region TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  source_updated_at TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  events JSONB NOT NULL,

  CHECK (jsonb_typeof(events) = 'array')
);

-- Registro de envio para evitar alertas duplicados.
CREATE TABLE IF NOT EXISTS shugo_deliveries (
  guild_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  occurrence TIMESTAMPTZ NOT NULL,

  lead_minutes INTEGER NOT NULL
    CHECK (lead_minutes BETWEEN 0 AND 120),

  channel_id TEXT NOT NULL,

  state TEXT NOT NULL DEFAULT 'claimed'
    CHECK (
      state IN ('claimed', 'sent', 'failed', 'uncertain')
    ),

  message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,

  PRIMARY KEY (
    guild_id,
    event_id,
    occurrence,
    lead_minutes
  )
);

-- Mensagem do painel que será atualizada pelo bot.
-- Cada servidor terá um painel principal.
CREATE TABLE IF NOT EXISTS shugo_panels (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,

  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_refreshed_at TIMESTAMPTZ
);