-- Estrutura anterior.
-- Mantida para preservar os dados existentes durante a migração.

CREATE TABLE IF NOT EXISTS event_log_settings (
  guild_id TEXT PRIMARY KEY
    CHECK (
      guild_id ~ '^[0-9]{17,20}$'
    ),

  configured BOOLEAN NOT NULL DEFAULT TRUE,

  default_channel_id TEXT
    CHECK (
      default_channel_id ~ '^[0-9]{17,20}$'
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

  CONSTRAINT event_log_settings_unconfigured_channel
    CHECK (
      configured
      OR default_channel_id IS NULL
    )
);

CREATE TABLE IF NOT EXISTS event_log_events (
  guild_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (
      event_type IN (
        'member_join',
        'member_leave',
        'member_ban',
        'member_unban',
        'message_edit',
        'message_delete'
      )
    ),

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  channel_id TEXT
    CHECK (
      channel_id ~ '^[0-9]{17,20}$'
    ),

  PRIMARY KEY (
    guild_id,
    event_type
  ),

  FOREIGN KEY (guild_id)
    REFERENCES event_log_settings (guild_id)
    ON DELETE CASCADE
);

-- Estrutura com várias configurações por servidor.

CREATE TABLE IF NOT EXISTS event_log_configs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  guild_id TEXT NOT NULL
    CHECK (
      guild_id ~ '^[0-9]{17,20}$'
    ),

  name TEXT NOT NULL DEFAULT 'Logs do servidor'
    CHECK (
      char_length(btrim(name)) BETWEEN 1 AND 100
    ),

  default_channel_id TEXT
    CHECK (
      default_channel_id ~ '^[0-9]{17,20}$'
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

  UNIQUE (
    guild_id,
    id
  )
);

CREATE INDEX IF NOT EXISTS event_log_configs_guild_id_idx
  ON event_log_configs (
    guild_id,
    id DESC
  );

-- Opções de eventos de cada configuração.
-- O catálogo inicial é ampliado pela migração abaixo.

CREATE TABLE IF NOT EXISTS event_log_config_events (
  guild_id TEXT NOT NULL,
  config_id BIGINT NOT NULL,

  event_type TEXT NOT NULL
    CONSTRAINT event_log_config_events_event_type_check
    CHECK (
      event_type IN (
        'member_join',
        'member_leave',
        'member_ban',
        'member_unban',
        'message_edit',
        'message_delete'
      )
    ),

  enabled BOOLEAN NOT NULL DEFAULT FALSE,

  -- NULL significa usar o canal padrão desta configuração.
  channel_id TEXT
    CHECK (
      channel_id ~ '^[0-9]{17,20}$'
    ),

  PRIMARY KEY (
    guild_id,
    config_id,
    event_type
  ),

  FOREIGN KEY (
    guild_id,
    config_id
  )
    REFERENCES event_log_configs (
      guild_id,
      id
    )
    ON DELETE CASCADE
);

-- Controle das migrações concluídas.

CREATE TABLE IF NOT EXISTS event_log_schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migração 1:
-- Transfere as configurações antigas para a estrutura
-- que permite várias configurações por servidor.
--
-- O marcador evita recriar uma configuração antiga
-- que tenha sido excluída pelo dashboard.

DO $migration$
DECLARE
  old_settings event_log_settings%ROWTYPE;
  new_config_id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(78219202);

  IF EXISTS (
    SELECT 1
    FROM event_log_schema_migrations
    WHERE name = 'multiple-configurations-v1'
  ) THEN
    RETURN;
  END IF;

  FOR old_settings IN
    SELECT *
    FROM event_log_settings
    WHERE configured = TRUE
    ORDER BY guild_id
  LOOP
    INSERT INTO event_log_configs (
      guild_id,
      name,
      default_channel_id,
      revision,
      created_by,
      updated_by,
      created_at,
      updated_at
    )
    VALUES (
      old_settings.guild_id,
      'Logs do servidor',
      old_settings.default_channel_id,
      old_settings.revision,
      old_settings.created_by,
      old_settings.updated_by,
      old_settings.created_at,
      old_settings.updated_at
    )
    RETURNING id INTO new_config_id;

    INSERT INTO event_log_config_events (
      guild_id,
      config_id,
      event_type,
      enabled,
      channel_id
    )
    SELECT
      previous.guild_id,
      new_config_id,
      previous.event_type,
      previous.enabled,
      previous.channel_id
    FROM event_log_events AS previous
    WHERE previous.guild_id = old_settings.guild_id;
  END LOOP;

  INSERT INTO event_log_schema_migrations (
    name
  )
  VALUES (
    'multiple-configurations-v1'
  );
END;
$migration$;

-- Migração 2:
-- Amplia os eventos permitidos na estrutura atual.
--
-- Não altera os canais nem a ativação dos eventos existentes.
-- Não cria configurações adicionais.
-- As tabelas antigas permanecem intactas.

DO $migration$
BEGIN
  PERFORM pg_advisory_xact_lock(78219202);

  IF EXISTS (
    SELECT 1
    FROM event_log_schema_migrations
    WHERE name = 'expanded-event-catalog-v2'
  ) THEN
    RETURN;
  END IF;

  ALTER TABLE event_log_config_events
    DROP CONSTRAINT IF EXISTS
      event_log_config_events_event_type_check;

  ALTER TABLE event_log_config_events
    ADD CONSTRAINT event_log_config_events_event_type_check
    CHECK (
      event_type IN (
        -- Membros
        'member_join',
        'member_leave',
        'member_ban',
        'member_unban',
        'member_kick',
        'member_nickname_update',
        'member_avatar_update',
        'member_roles_update',
        'member_timeout_add',
        'member_timeout_remove',

        -- Mensagens
        'message_edit',
        'message_delete',
        'message_bulk_delete',

        -- Cargos
        'role_create',
        'role_update',
        'role_delete',

        -- Canais
        'channel_create',
        'channel_update',
        'channel_delete',

        -- Voz
        'voice_join',
        'voice_leave',
        'voice_move',
        'voice_mute_update',
        'voice_deaf_update',

        -- Servidor
        'guild_update',

        -- Emojis personalizados
        'emoji_create',
        'emoji_update',
        'emoji_delete'
      )
    );

  INSERT INTO event_log_schema_migrations (
    name
  )
  VALUES (
    'expanded-event-catalog-v2'
  );
END;
$migration$;