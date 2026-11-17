const PAGE_SIZE = 25;
const MAX_ID = 9223372036854775807n;

const PREFIXES = Object.freeze({
  announcements: ['announcement.'],
  autoresponses: ['autoresponse.'],
  tickets: ['ticket.panel.'],
  roles: ['role.panel.'],
  welcome: ['welcome.'],
  leave: ['leave.'],
  autorole: ['autorole.'],
  alerts: ['shugo.alert.', 'shugo.embed.'],
  eventlogs: ['eventlog.'],
  moderation: ['moderation.'],
});

export const auditModules = Object.freeze([
  {
    id: 'all',
    name: 'Todos os módulos',
  },
  {
    id: 'announcements',
    name: 'Anúncios',
  },
  {
    id: 'autoresponses',
    name: 'Respostas automáticas',
  },
  {
    id: 'tickets',
    name: 'Tickets',
  },
  {
    id: 'roles',
    name: 'Cargos por botões',
  },
  {
    id: 'welcome',
    name: 'Boas-vindas',
  },
  {
    id: 'leave',
    name: 'Mensagens de saída',
  },
  {
    id: 'autorole',
    name: 'Cargo automático',
  },
  {
    id: 'alerts',
    name: 'Alertas de eventos',
  },
  {
    id: 'eventlogs',
    name: 'Logs do servidor',
  },
  {
    id: 'moderation',
    name: 'Moderação',
  },
]);

const LABELS = Object.freeze({
  'announcement.create':
    'Rascunho de anúncio criado',

  'announcement.update':
    'Rascunho de anúncio editado',

  'announcement.duplicate':
    'Rascunho de anúncio duplicado',

  'announcement.delete':
    'Rascunho de anúncio excluído',

  'autoresponse.create':
    'Resposta automática criada',

  'autoresponse.update':
    'Resposta automática editada',

  'autoresponse.delete':
    'Resposta automática excluída',

  'ticket.panel.create':
    'Painel de tickets criado',

  'ticket.panel.update':
    'Painel de tickets editado',

  'ticket.panel.duplicate':
    'Painel de tickets duplicado',

  'ticket.panel.delete':
    'Rascunho de tickets excluído',

  'role.panel.create':
    'Painel de cargos criado',

  'role.panel.update':
    'Painel de cargos editado',

  'role.panel.duplicate':
    'Painel de cargos duplicado',

  'role.panel.delete':
    'Rascunho de cargos excluído',

  'welcome.settings.create':
    'Configuração de boas-vindas criada',

  'welcome.settings.update':
    'Configuração de boas-vindas editada',

  'welcome.settings.delete':
    'Configuração de boas-vindas excluída',

  'welcome.settings.configure':
    'Configurações de entrada alteradas',

  'leave.settings.create':
    'Configuração de mensagem de saída criada',

  'leave.settings.update':
    'Configuração de mensagem de saída editada',

  'leave.settings.delete':
    'Configuração de mensagem de saída excluída',

  'autorole.settings.create':
    'Configuração de cargo automático criada',

  'autorole.settings.update':
    'Configuração de cargo automático editada',

  'autorole.settings.delete':
    'Configuração de cargo automático excluída',

  'shugo.alert.configure':
    'Configuração de alerta alterada',

  'shugo.alert.delete':
    'Configuração de alerta excluída',

  'shugo.embed.configure':
    'Modelo de embed de alerta alterado',

  'eventlog.settings.create':
    'Configuração de logs do servidor criada',

  'eventlog.settings.update':
    'Configuração de logs do servidor editada',

  'eventlog.settings.delete':
    'Configuração de logs do servidor excluída',

  'moderation.case.create':
    'Rascunho de caso de moderação criado',

  'moderation.case.update':
    'Rascunho de caso de moderação editado',

  'moderation.case.delete':
    'Rascunho de caso de moderação excluído',

  'moderation.case.apply':
    'Advertência registrada',

  'moderation.case.revoke':
    'Advertência revogada',

  'moderation.rule.create':
    'Regra de moderação criada',

  'moderation.rule.update':
    'Regra de moderação editada',

  'moderation.rule.delete':
    'Regra de moderação excluída',
});

function fail(message) {
  const error = new Error(message);

  error.name = 'AuditLogError';
  error.statusCode = 400;

  throw error;
}

function validateGuildId(guildId) {
  if (
    typeof guildId !== 'string' ||
    !/^\d{17,20}$/.test(guildId)
  ) {
    fail('Escolha um servidor válido.');
  }
}

function validateCursor(before) {
  if (
    typeof before !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(before) ||
    BigInt(before) > MAX_ID
  ) {
    fail(
      'Paginação inválida. Atualize os registros.',
    );
  }
}

function moduleFor(action) {
  for (
    const [module, prefixes] of
    Object.entries(PREFIXES)
  ) {
    if (
      prefixes.some(
        (prefix) => action.startsWith(prefix),
      )
    ) {
      return module;
    }
  }

  return 'other';
}

function publicLog(row) {
  return {
    id: String(row.id),
    guildId: row.guild_id,
    actor: row.actor,
    action: row.action,

    description:
      Object.hasOwn(LABELS, row.action)
        ? LABELS[row.action]
        : row.action,

    module: moduleFor(row.action),
    detail: row.detail,

    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at,
  };
}

export async function listAuditLogs(
  db,
  {
    guildId,
    before = null,
    module = 'all',
  },
) {
  validateGuildId(guildId);

  if (before !== null) {
    validateCursor(before);
  }

  if (
    typeof module !== 'string' ||
    (
      module !== 'all' &&
      !Object.hasOwn(PREFIXES, module)
    )
  ) {
    fail(
      'Escolha um módulo válido para consultar os registros.',
    );
  }

  const values = [guildId];
  const conditions = ['guild_id = $1'];

  if (before !== null) {
    values.push(before);

    conditions.push(
      `id < $${values.length}`,
    );
  }

  if (module !== 'all') {
    values.push(
      PREFIXES[module].map(
        (prefix) => `${prefix}%`,
      ),
    );

    conditions.push(
      `action LIKE ANY($${values.length}::text[])`,
    );
  }

  // A consulta fica restrita ao servidor escolhido.
  // Os filtros usam valores parametrizados.
  const { rows } = await db.query(
    `
      SELECT
        id,
        guild_id,
        actor,
        action,
        detail,
        created_at
      FROM audit
      WHERE ${conditions.join(' AND ')}
      ORDER BY id DESC
      LIMIT ${PAGE_SIZE + 1}
    `,
    values,
  );

  const page = rows.slice(
    0,
    PAGE_SIZE,
  );

  return {
    logs: page.map(publicLog),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page[page.length - 1].id)
        : null,
  };
}