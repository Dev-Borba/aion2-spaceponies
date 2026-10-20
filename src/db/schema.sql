CREATE TABLE IF NOT EXISTS guild_config (
 guild_id text PRIMARY KEY, channel_id text, role_id text,
 lead_minutes integer NOT NULL DEFAULT 10 CHECK(lead_minutes BETWEEN 0 AND 120), enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, guild_id text NOT NULL,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 category text NOT NULL CHECK(category IN ('worldboss','abismo','shugo','outro')),
 weekdays integer[] NOT NULL, local_time text NOT NULL,
 timezone text NOT NULL DEFAULT 'America/Sao_Paulo', region text NOT NULL DEFAULT 'SA' CHECK(region='SA'),
 source text, evidence text, verified_by text, verified_at timestamptz, valid_until timestamptz,
 enabled boolean NOT NULL DEFAULT false, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_guild ON events(guild_id);
CREATE TABLE IF NOT EXISTS deliveries (
 event_id bigint REFERENCES events(id) ON DELETE CASCADE, occurrence timestamptz NOT NULL,
 lead_minutes integer NOT NULL, state text NOT NULL CHECK(state IN ('claimed','sent','failed','uncertain')),
 claimed_at timestamptz NOT NULL DEFAULT now(), message_id text, error text,
 PRIMARY KEY(event_id,occurrence,lead_minutes)
);
CREATE TABLE IF NOT EXISTS audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, guild_id text NOT NULL, actor text NOT NULL,
 action text NOT NULL, detail jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
