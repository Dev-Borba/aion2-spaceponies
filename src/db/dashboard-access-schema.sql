-- Cargos do Discord que também podem entrar no site e configurar a MABEL,
-- além de quem já tem Gerenciar Servidor. Só quem tem Gerenciar Servidor
-- muda esta lista (conferido no site).
CREATE TABLE IF NOT EXISTS dashboard_access_roles (
  guild_id TEXT NOT NULL
    CHECK (guild_id ~ '^[0-9]{17,20}$'),

  role_id TEXT NOT NULL
    CHECK (role_id ~ '^[0-9]{17,20}$'),

  created_by TEXT NOT NULL
    CHECK (created_by ~ '^[0-9]{17,20}$'),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (guild_id, role_id),

  -- O @everyone (mesmo ID do servidor) não pode ganhar acesso.
  CONSTRAINT dashboard_access_roles_everyone
    CHECK (role_id <> guild_id)
);
