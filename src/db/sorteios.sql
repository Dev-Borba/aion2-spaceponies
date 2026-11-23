CREATE TABLE IF NOT EXISTS mabel_sorteios ( modelos JSONB,
  id bigserial PRIMARY KEY,
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  actor text NOT NULL,
  prize text NOT NULL,
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 43200),
  state text NOT NULL DEFAULT 'fila',
  msg text,
  ends timestamptz,
  winner text,
  entrants integer,
  retry timestamptz NOT NULL DEFAULT now(),
  error text,
  created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mabel_sorteios_guild
  ON mabel_sorteios(guild_id,id DESC);

