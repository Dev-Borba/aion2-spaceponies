import { PermissionFlagsBits } from 'discord.js';
import { mutate } from '../../../db/index.js';

export const ptFunctions = Object.freeze({
  tank: Object.freeze({
    name: 'Tank',
    emoji: '🛡️',
    capacity: 1,
  }),
  healer: Object.freeze({
    name: 'Healer',
    emoji: '💚',
    capacity: 1,
  }),
  dps: Object.freeze({
    name: 'DPS',
    emoji: '⚔️',
    capacity: 3,
  }),
});

function fail(message) {
  const error = new Error(message);
  error.name = 'PtValidationError';
  throw error;
}

function validateDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`ID de ${label} inválido.`);
  }
}

function mapSettings(row) {
  return {
    guildId: row.guild_id,
    tankRoleId: row.tank_role_id,
    healerRoleId: row.healer_role_id,
    dpsRoleId: row.dps_role_id,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

export async function getPtSettings(db, guildId) {
  validateDiscordId(guildId, 'servidor');

  const { rows } = await db.query(
    `
      SELECT
        guild_id,
        tank_role_id,
        healer_role_id,
        dps_role_id,
        updated_by,
        updated_at
      FROM pt_settings
      WHERE guild_id = $1
    `,
    [guildId],
  );

  return rows[0] ? mapSettings(rows[0]) : null;
}

export async function savePtSettings(
  db,
  {
    guild,
    actorId,
    tankRoleId,
    healerRoleId,
    dpsRoleId,
  },
) {
  if (!guild?.id) {
    fail('Use a configuração dentro de um servidor.');
  }

  validateDiscordId(guild.id, 'servidor');
  validateDiscordId(actorId, 'usuário');
  validateDiscordId(tankRoleId, 'cargo Tank');
  validateDiscordId(healerRoleId, 'cargo Healer');
  validateDiscordId(dpsRoleId, 'cargo DPS');

  const roleIds = [
    tankRoleId,
    healerRoleId,
    dpsRoleId,
  ];

  if (new Set(roleIds).size !== 3) {
    fail('Escolha três cargos diferentes para Tank, Healer e DPS.');
  }

  if (roleIds.includes(guild.id)) {
    fail('O cargo @everyone não pode representar uma função de PT.');
  }

  // Busca o membro novamente para conferir a permissão atual.
  const actor = await guild.members.fetch({
    user: actorId,
    force: true,
  });

  if (
    !actor.permissions.has(
      PermissionFlagsBits.ManageGuild,
    )
  ) {
    fail(
      'Você precisa da permissão Gerenciar Servidor para configurar as funções de PT.',
    );
  }

  // Busca os cargos atuais do servidor.
  const roles = await guild.roles.fetch();

  for (const [functionName, roleId] of [
    ['Tank', tankRoleId],
    ['Healer', healerRoleId],
    ['DPS', dpsRoleId],
  ]) {
    const role = roles.get(roleId);

    if (
      !role ||
      role.guild.id !== guild.id ||
      role.managed
    ) {
      fail(
        `Escolha um cargo comum deste servidor para ${functionName}.`,
      );
    }
  }

  // Esses cargos são usados para identificar funções.
  // Não precisam permitir menções.
  const result = await mutate(
    db,
    guild.id,
    actorId,
    'pt.settings.configure',
    {
      tankRoleId,
      healerRoleId,
      dpsRoleId,
    },
    `
      INSERT INTO pt_settings (
        guild_id,
        tank_role_id,
        healer_role_id,
        dps_role_id,
        updated_by
      )
      VALUES ($1, $2, $3, $4, $5)

      ON CONFLICT (guild_id)
      DO UPDATE SET
        tank_role_id = EXCLUDED.tank_role_id,
        healer_role_id = EXCLUDED.healer_role_id,
        dps_role_id = EXCLUDED.dps_role_id,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()

      RETURNING *
    `,
    [
      guild.id,
      tankRoleId,
      healerRoleId,
      dpsRoleId,
      actorId,
    ],
  );

  return mapSettings(result.rows[0]);
}