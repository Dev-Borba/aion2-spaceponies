-- Tickets abertos pelos membros nos painéis de atendimento.
-- O painel pode ser apagado depois; o ticket guarda o assunto como texto.
CREATE TABLE IF NOT EXISTS tickets (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  -- Número mostrado para as pessoas (#0001), por servidor.
  number INTEGER NOT NULL
    CHECK (number >= 1),

  panel_id BIGINT,

  -- Texto do botão escolhido ao abrir.
  topic TEXT NOT NULL
    CHECK (char_length(btrim(topic)) BETWEEN 1 AND 80),

  opener_id TEXT NOT NULL
    CHECK (opener_id ~ '^[0-9]{17,20}$'),

  -- Nome de quem abriu, para a lista do site.
  opener_name TEXT NOT NULL DEFAULT ''
    CHECK (char_length(opener_name) <= 100),

  -- Canal privado do ticket (vazio só enquanto está sendo criado).
  channel_id TEXT UNIQUE
    CHECK (channel_id ~ '^[0-9]{17,20}$'),

  staff_role_id TEXT
    CHECK (staff_role_id ~ '^[0-9]{17,20}$'),

  state TEXT NOT NULL DEFAULT 'open'
    CHECK (state IN ('open', 'closed')),

  closed_by TEXT
    CHECK (closed_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (guild_id, number),

  CONSTRAINT tickets_closed_pair
    CHECK ((state = 'closed') = (closed_at IS NOT NULL))
);

-- Cada membro tem no máximo um ticket aberto por servidor.
CREATE UNIQUE INDEX IF NOT EXISTS tickets_one_open_per_member
  ON tickets (guild_id, opener_id)
  WHERE state = 'open';

CREATE INDEX IF NOT EXISTS tickets_guild_created_idx
  ON tickets (guild_id, created_at DESC, id DESC);
