import {
  getPtParty,
  getPtFunctionSlots,
  getPtFunctionRoleId,
  ptError,
  validatePtDiscordId,
  validatePtId,
} from './pt-parties.js';

function validateContext(input) {
  validatePtDiscordId(input.guildId, 'servidor');
  validatePtId(input.partyId);
  validatePtDiscordId(input.actorId, 'usuário');
  validatePtDiscordId(input.channelId, 'canal');
  validatePtDiscordId(input.messageId, 'mensagem');
}

function requireOpenParty(party) {
  if (!['forming', 'full'].includes(party.state)) {
    throw ptError('Esta PT já foi encerrada ou cancelada.');
  }
}

async function writeAudit(connection, input, action, detail) {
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
      input.guildId,
      input.actorId,
      action,
      JSON.stringify({
        partyId: input.partyId,
        ...detail,
      }),
    ],
  );
}

async function updatePartyState(connection, input) {
  await connection.query(
    `
      UPDATE pt_parties AS party
      SET
        state = CASE
          WHEN (
            SELECT COUNT(*)
            FROM pt_members AS member
            WHERE member.party_id = party.id
              AND member.guild_id = party.guild_id
          ) = 5
          THEN 'full'
          ELSE 'forming'
        END,
        revision = revision + 1,
        updated_at = NOW()
      WHERE guild_id = $1
        AND id = $2::bigint
    `,
    [input.guildId, input.partyId],
  );
}

async function withLockedParty(db, input, action) {
  validateContext(input);

  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    const locked = await connection.query(
      `
        SELECT id
        FROM pt_parties
        WHERE guild_id = $1
          AND id = $2::bigint
        FOR UPDATE
      `,
      [input.guildId, input.partyId],
    );

    if (locked.rowCount === 0) {
      throw ptError('Esta PT não foi encontrada neste servidor.');
    }

    const party = await getPtParty(
      connection,
      input.guildId,
      input.partyId,
    );

    // Aceita ações somente na mensagem registrada da PT.
    if (
      party.channelId !== input.channelId ||
      party.messageId !== input.messageId
    ) {
      throw ptError(
        'Esta mensagem não corresponde ao painel atual da PT.',
      );
    }

    const result = await action(connection, party);

    const updatedParty = await getPtParty(
      connection,
      input.guildId,
      input.partyId,
    );

    await connection.query('COMMIT');

    return {
      ...result,
      party: updatedParty,
    };
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function joinPtParty(db, input) {
  const {
    partyFunction,
    memberRoleIds,
  } = input;

  const allowedSlots = getPtFunctionSlots(partyFunction);

  if (
    !Array.isArray(memberRoleIds) ||
    !memberRoleIds.every(
      (id) => typeof id === 'string' && /^\d{17,20}$/.test(id),
    )
  ) {
    throw ptError('Não foi possível conferir seus cargos.');
  }

  return withLockedParty(
    db,
    input,
    async (connection, party) => {
      requireOpenParty(party);

      const requiredRoleId = getPtFunctionRoleId(
        party,
        partyFunction,
      );

      if (!memberRoleIds.includes(requiredRoleId)) {
        throw ptError(
          'Você não possui o cargo correspondente à função escolhida.',
        );
      }

      const currentMember = party.members.find(
        (member) => member.userId === input.actorId,
      );

      if (currentMember?.partyFunction === partyFunction) {
        return {
          changed: false,
          action: 'already_joined',
        };
      }

      const occupiedSlots = new Set(
        party.members
          .filter((member) => member.userId !== input.actorId)
          .map((member) => member.slot),
      );

      const slot = allowedSlots.find(
        (candidate) => !occupiedSlots.has(candidate),
      );

      if (slot === undefined) {
        throw ptError(
          'As vagas dessa função já estão preenchidas. ' +
          'Sua inscrição atual, se houver, foi mantida.',
        );
      }

      // Quem já participa pode trocar de função.
      // A troca ocupa a nova vaga e libera a antiga na mesma operação.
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

          ON CONFLICT (party_id, user_id)
          DO UPDATE SET
            slot = EXCLUDED.slot,
            party_role = EXCLUDED.party_role
        `,
        [
          input.partyId,
          input.guildId,
          input.actorId,
          slot,
          partyFunction,
        ],
      );

      await updatePartyState(connection, input);

      await writeAudit(
        connection,
        input,
        currentMember ? 'pt.member.switch' : 'pt.member.join',
        {
          previousFunction:
            currentMember?.partyFunction ?? null,
          partyFunction,
          slot,
        },
      );

      return {
        changed: true,
        action: currentMember ? 'switched' : 'joined',
      };
    },
  );
}

export async function leavePtParty(db, input) {
  return withLockedParty(
    db,
    input,
    async (connection, party) => {
      requireOpenParty(party);

      const currentMember = party.members.find(
        (member) => member.userId === input.actorId,
      );

      if (!currentMember) {
        return {
          changed: false,
          action: 'not_joined',
        };
      }

      await connection.query(
        `
          DELETE FROM pt_members
          WHERE guild_id = $1
            AND party_id = $2::bigint
            AND user_id = $3
        `,
        [
          input.guildId,
          input.partyId,
          input.actorId,
        ],
      );

      await updatePartyState(connection, input);

      await writeAudit(
        connection,
        input,
        'pt.member.leave',
        {
          partyFunction: currentMember.partyFunction,
          slot: currentMember.slot,
        },
      );

      return {
        changed: true,
        action: 'left',
      };
    },
  );
}

export async function cancelPtParty(db, input) {
  return withLockedParty(
    db,
    input,
    async (connection, party) => {
      // canManage deverá ser calculado pelo handler
      // com as permissões atuais do membro no Discord.
      const authorized =
        party.leaderId === input.actorId ||
        input.canManage === true;

      if (!authorized) {
        throw ptError(
          'Somente o criador da PT ou um membro com ' +
          'Gerenciar Servidor pode cancelar este grupo.',
        );
      }

      if (party.state === 'cancelled') {
        return {
          changed: false,
          action: 'already_cancelled',
        };
      }

      requireOpenParty(party);

      await connection.query(
        `
          UPDATE pt_parties
          SET state = 'cancelled',
              revision = revision + 1,
              updated_at = NOW()
          WHERE guild_id = $1
            AND id = $2::bigint
        `,
        [input.guildId, input.partyId],
      );

      await writeAudit(
        connection,
        input,
        'pt.party.cancel',
        {},
      );

      return {
        changed: true,
        action: 'cancelled',
      };
    },
  );
}