import { getPtSettings } from './pt-settings.js';

const FUNCTION_SLOTS = Object.freeze({
  tank: [1],
  healer: [2],
  dps: [3, 4, 5],
});

export function ptError(message) {
  const error = new Error(message);
  error.name = 'PtValidationError';
  return error;
}

export function validatePtDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    throw ptError(`ID de ${label} inválido.`);
  }
}

export function validatePtId(partyId) {
  if (
    typeof partyId !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(partyId) ||
    BigInt(partyId) > 9_223_372_036_854_775_807n
  ) {
    throw ptError('ID da PT inválido.');
  }
}

export function getPtFunctionSlots(partyFunction) {
  if (!Object.hasOwn(FUNCTION_SLOTS, partyFunction)) {
    throw ptError('Escolha Tank, Healer ou DPS.');
  }

  return [...FUNCTION_SLOTS[partyFunction]];
}

export function getPtFunctionRoleId(party, partyFunction) {
  switch (partyFunction) {
    case 'tank':
      return party.tankRoleId;
    case 'healer':
      return party.healerRoleId;
    case 'dps':
      return party.dpsRoleId;
    default:
      throw ptError('Escolha Tank, Healer ou DPS.');
  }
}

function validateText(value, label, maximum, required = false) {
  if (typeof value !== 'string' || value.includes('\0')) {
    throw ptError(`${label} inválida.`);
  }

  const text = value.replace(/\r\n?/g, '\n').trim();

  if (required && !text) {
    throw ptError(`Preencha ${label.toLowerCase()}.`);
  }

  if (text.length > maximum) {
    throw ptError(
      `${label} deve ter até ${maximum} caracteres.`,
    );
  }

  return text;
}

function mapParty(row) {
  return {
    id: String(row.id),
    guildId: row.guild_id,
    channelId: row.channel_id,
    messageId: row.message_id,
    leaderId: row.leader_id,
    dungeon: row.dungeon,
    description: row.description,
    startsAt: row.starts_at,
    state: row.state,
    tankRoleId: row.tank_role_id,
    healerRoleId: row.healer_role_id,
    dpsRoleId: row.dps_role_id,
    revision: row.revision,
    readyNoticeState: row.ready_notice_state,
    readyNoticeMessageId: row.ready_notice_message_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    members: row.members,
  };
}

// Aceita tanto o Pool quanto uma conexão em transação.
export async function getPtParty(db, guildId, partyId) {
  validatePtDiscordId(guildId, 'servidor');
  validatePtId(partyId);

  const { rows } = await db.query(
    `
      SELECT
        party.*,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'userId', member.user_id,
                'slot', member.slot,
                'partyFunction', member.party_role
              )
              ORDER BY member.slot
            )
            FROM pt_members AS member
            WHERE member.party_id = party.id
              AND member.guild_id = party.guild_id
          ),
          '[]'::jsonb
        ) AS members
      FROM pt_parties AS party
      WHERE party.guild_id = $1
        AND party.id = $2::bigint
    `,
    [guildId, partyId],
  );

  return rows[0] ? mapParty(rows[0]) : null;
}

export async function createPtParty(
  db,
  {
    guildId,
    channelId,
    leaderId,
    dungeon,
    description = '',
    startsAt = null,
    leaderFunction,
    memberRoleIds,
  },
) {
  validatePtDiscordId(guildId, 'servidor');
  validatePtDiscordId(channelId, 'canal');
  validatePtDiscordId(leaderId, 'líder');

  const cleanDungeon = validateText(
    dungeon,
    'Dungeon',
    100,
    true,
  );

  const cleanDescription = validateText(
    description,
    'Descrição',
    1000,
  );

  const slots = getPtFunctionSlots(leaderFunction);

  if (
    !Array.isArray(memberRoleIds) ||
    !memberRoleIds.every(
      (id) => typeof id === 'string' && /^\d{17,20}$/.test(id),
    )
  ) {
    throw ptError('Não foi possível conferir seus cargos.');
  }

  let scheduledAt = null;

  if (startsAt !== null) {
    if (
      !(startsAt instanceof Date) ||
      !Number.isFinite(startsAt.getTime()) ||
      startsAt.getTime() <= Date.now()
    ) {
      throw ptError('Escolha um horário futuro para a PT.');
    }

    scheduledAt = startsAt.toISOString();
  }

  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    // Mantém o mapeamento estável durante a criação.
    const settingsResult = await connection.query(
      `
        SELECT guild_id
        FROM pt_settings
        WHERE guild_id = $1
        FOR SHARE
      `,
      [guildId],
    );

    if (settingsResult.rowCount === 0) {
      throw ptError(
        'As funções de PT ainda não foram configuradas. ' +
        'Peça a um administrador para usar /pt configurar.',
      );
    }

    const settings = await getPtSettings(
      connection,
      guildId,
    );

    const requiredRoleId = getPtFunctionRoleId(
      settings,
      leaderFunction,
    );

    if (!memberRoleIds.includes(requiredRoleId)) {
      throw ptError(
        'Você não possui o cargo correspondente à função escolhida.',
      );
    }

    const result = await connection.query(
      `
        INSERT INTO pt_parties (
          guild_id,
          channel_id,
          leader_id,
          dungeon,
          description,
          starts_at,
          tank_role_id,
          healer_role_id,
          dps_role_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id
      `,
      [
        guildId,
        channelId,
        leaderId,
        cleanDungeon,
        cleanDescription,
        scheduledAt,
        settings.tankRoleId,
        settings.healerRoleId,
        settings.dpsRoleId,
      ],
    );

    const partyId = String(result.rows[0].id);

    await connection.query(
      `
        INSERT INTO pt_members (
          party_id,
          guild_id,
          user_id,
          slot,
          party_role
        )
        VALUES ($1::bigint, $2, $3, $4, $5)
      `,
      [
        partyId,
        guildId,
        leaderId,
        slots[0],
        leaderFunction,
      ],
    );

    await connection.query(
      `
        INSERT INTO audit (
          guild_id,
          actor,
          action,
          detail
        )
        VALUES ($1, $2, $3, $4)
      `,
      [
        guildId,
        leaderId,
        'pt.party.create',
        JSON.stringify({
          partyId,
          dungeon: cleanDungeon,
          leaderFunction,
          channelId,
        }),
      ],
    );

    const party = await getPtParty(
      connection,
      guildId,
      partyId,
    );

    await connection.query('COMMIT');

    return party;
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function attachPtMessage(
  db,
  {
    guildId,
    partyId,
    channelId,
    messageId,
  },
) {
  validatePtDiscordId(guildId, 'servidor');
  validatePtId(partyId);
  validatePtDiscordId(channelId, 'canal');
  validatePtDiscordId(messageId, 'mensagem');

  const { rowCount } = await db.query(
    `
      UPDATE pt_parties
      SET message_id = $4,
          updated_at = NOW()
      WHERE guild_id = $1
        AND id = $2::bigint
        AND channel_id = $3
        AND state = 'forming'
        AND (
          message_id IS NULL
          OR message_id = $4
        )
    `,
    [
      guildId,
      partyId,
      channelId,
      messageId,
    ],
  );

  if (rowCount !== 1) {
    throw ptError(
      'Não foi possível vincular a mensagem à PT.',
    );
  }

  return getPtParty(db, guildId, partyId);
}