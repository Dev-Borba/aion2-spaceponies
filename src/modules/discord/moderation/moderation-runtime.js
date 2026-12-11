import { PermissionFlagsBits } from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';
import { recordModerationWarning } from './moderation-warnings.js';
import { moderationRuleTypes } from './moderation-rules.js';

// Regras automáticas de moderação: o site salva em moderation_rules
// (moderation-rules.js); aqui o bot confere cada mensagem nova.
// A equipe (quem pode Gerenciar mensagens) nunca é afetada.

const P = PermissionFlagsBits;
const CACHE_MS = 30_000;
const AVISO_MS = 8_000;
const PAUSA_MS = 10_000;

const CONVITE =
  /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/i;

const LINK = /https?:\/\/[^\s<>()]+/gi;

// Links do próprio Discord (mensagens, anexos e GIFs do seletor) não contam como externos.
const DOMINIOS_DISCORD = [
  'discord.com',
  'discord.gg',
  'discordapp.com',
  'discordapp.net',
  'discord.media',
  'tenor.com',
];

const rotulo = new Map(
  moderationRuleTypes.map((t) => [t.ruleType, t.label]),
);

/* ───────── Regras (cache curto) ───────── */

const cache = new Map();

async function regras(db, guildId) {
  let item = cache.get(guildId);

  if (!item || Date.now() - item.at > CACHE_MS) {
    item = {
      at: Date.now(),
      lista: db
        .query(
          `SELECT r.id::text AS id, r.name, r.rule_type, r.action, r.timeout_seconds,
                  r.message_limit, r.window_seconds, r.mention_limit,
                  COALESCE(array_agg(e.target_id) FILTER (WHERE e.target_type = 'channel'), '{}') AS canais,
                  COALESCE(array_agg(e.target_id) FILTER (WHERE e.target_type = 'role'), '{}') AS cargos
             FROM moderation_rules r
             LEFT JOIN moderation_rule_exemptions e
               ON e.guild_id = r.guild_id AND e.rule_id = r.id
            WHERE r.guild_id = $1 AND r.enabled
            GROUP BY r.id
            ORDER BY r.id`,
          [guildId],
        )
        .then(({ rows }) => rows),
    };
    cache.set(guildId, item);
    item.lista.catch(() => cache.delete(guildId));
  }

  return item.lista;
}

export function clearModerationCache() {
  cache.clear();
}

/* ───────── Detecção ───────── */

// Mensagens recentes de cada pessoa, por regra de excesso de mensagens.
const historico = new Map();
// Depois de agir, espera um pouco antes de agir de novo com a mesma pessoa.
const pausa = new Map();

function linksExternos(texto) {
  for (const url of texto.match(LINK) ?? []) {
    let host;

    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }

    if (!DOMINIOS_DISCORD.some((d) => host === d || host.endsWith(`.${d}`))) {
      return true;
    }
  }

  return false;
}

function infringe(regra, message) {
  const texto = message.content ?? '';

  switch (regra.rule_type) {
    case 'invite_links':
      return CONVITE.test(texto);

    case 'external_links':
      return linksExternos(texto);

    case 'mention_spam': {
      const total =
        message.mentions.users.filter((u) => u.id !== message.author.id).size +
        message.mentions.roles.size +
        (message.mentions.everyone ? 1 : 0);
      return total >= regra.mention_limit;
    }

    case 'message_spam': {
      const chave = `${message.guildId}:${regra.id}:${message.author.id}`;
      const agora = Date.now();
      const janela = regra.window_seconds * 1000;
      const lista = (historico.get(chave) ?? []).filter((t) => agora - t < janela);
      lista.push(agora);

      if (lista.length >= regra.message_limit) {
        historico.delete(chave);
        return true;
      }

      historico.set(chave, lista);
      return false;
    }

    default:
      return false;
  }
}

// Limpa o histórico antigo de vez em quando (no máximo 5 minutos de janela).
setInterval(() => {
  const agora = Date.now();

  for (const [chave, lista] of historico) {
    if (!lista.some((t) => agora - t < 300_000)) historico.delete(chave);
  }

  for (const [chave, ate] of pausa) {
    if (ate < agora) pausa.delete(chave);
  }
}, 60_000).unref();

/* ───────── Ações ───────── */

const duracao = (s) => {
  if (s % 86400 === 0) return `${s / 86400} dia${s === 86400 ? '' : 's'}`;
  if (s % 3600 === 0) return `${s / 3600} hora${s === 3600 ? '' : 's'}`;
  return `${Math.round(s / 60)} minuto${s === 60 ? '' : 's'}`;
};

async function avisar(message, texto) {
  const me = message.guild.members.me;

  if (!message.channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages])) {
    return;
  }

  const aviso = await message.channel
    .send({
      content: `${message.author} ${texto}`,
      allowedMentions: { users: [message.author.id] },
    })
    .catch(() => null);

  if (aviso) setTimeout(() => aviso.delete().catch(() => {}), AVISO_MS).unref?.();
}

async function registrarCastigo(db, { guildId, botId, alvoId, motivo, segundos }) {
  const { rows } = await db.query(
    `INSERT INTO moderation_cases (
       guild_id, target_user_id, action, reason, timeout_seconds, state,
       created_by, updated_by, applied_by, applied_at
     )
     VALUES ($1, $2, 'timeout', $3, $4, 'applied', $5, $5, $5, NOW())
     RETURNING id::text AS id`,
    [guildId, alvoId, motivo, segundos, botId],
  );

  await db.query(
    'INSERT INTO audit (guild_id, actor, action, detail) VALUES ($1, $2, $3, $4)',
    [
      guildId,
      botId,
      'moderation.case.apply',
      JSON.stringify({ id: rows[0].id, targetUserId: alvoId, action: 'timeout', timeoutSeconds: segundos, reason: motivo, via: 'regra automática' }),
    ],
  );

  return rows[0].id;
}

async function agir(db, regra, message) {
  const guild = message.guild;
  const me = guild.members.me;
  const tipo = rotulo.get(regra.rule_type) ?? regra.rule_type;
  const motivo = `Regra automática “${regra.name}” (${tipo.toLowerCase()}).`;
  const podeApagar = message.channel.permissionsFor(me)?.has(P.ManageMessages);
  const regraTxt = `isso não é permitido aqui (${tipo.toLowerCase()})`;

  if (regra.action === 'warn') {
    const caso = await recordModerationWarning(db, {
      guildId: guild.id,
      actorId: me.id,
      targetUserId: message.author.id,
      reason: motivo,
    });
    await avisar(message, `você recebeu uma advertência (caso #${caso.id}): ${regraTxt}.`);
    return false;
  }

  if (!podeApagar) {
    avisarAdmin(guild.id, 'moderation', `apagar:${message.channelId}`, 'Moderação sem permissão para apagar',
      `A regra **${regra.name}** pegou uma mensagem em <#${message.channelId}>, mas a MABEL não pode apagar mensagens lá. Ela precisa de **Gerenciar mensagens** nesse canal.`);
  }

  const apagou = podeApagar ? await message.delete().then(() => true, () => false) : false;
  const removida = apagou ? `sua mensagem foi removida: ${regraTxt}.` : `${regraTxt}.`;

  if (regra.action === 'delete') {
    await avisar(message, removida);
    return apagou;
  }

  // Castigo temporário.
  const membro = message.member;

  if (!me.permissions.has(P.ModerateMembers)) {
    avisarAdmin(guild.id, 'moderation', 'castigo', 'Moderação sem permissão para castigar',
      `A regra **${regra.name}** deveria aplicar castigo temporário, mas a MABEL não tem **Moderar membros**. Por enquanto ela só apaga a mensagem.`);
  }

  if (!membro?.moderatable || !me.permissions.has(P.ModerateMembers)) {
    await avisar(message, removida);
    return apagou;
  }

  await membro.timeout(regra.timeout_seconds * 1000, motivo);
  const id = await registrarCastigo(db, {
    guildId: guild.id,
    botId: me.id,
    alvoId: membro.id,
    motivo,
    segundos: regra.timeout_seconds,
  });
  await avisar(message, `você ficou de castigo por ${duracao(regra.timeout_seconds)} (caso #${id}): ${regraTxt}.`);
  return apagou;
}

/* ───────── Entrada ───────── */

/** Devolve true quando a mensagem foi removida (as respostas automáticas não devem responder). */
export function createModerationHandler({ db }) {
  return async function handleModeration(message) {
    if (!message.inGuild() || message.author.bot || message.webhookId || !message.member) {
      return false;
    }

    const lista = await regras(db, message.guildId);
    if (!lista.length) return false;

    // A equipe nunca é afetada.
    if (message.member.permissions.has(P.ManageMessages)) return false;

    const canalId = message.channelId;
    const pai = message.channel.parentId;
    const cargos = message.member.roles.cache;

    for (const regra of lista) {
      if (regra.canais.includes(canalId) || (pai && regra.canais.includes(pai))) continue;
      if (regra.cargos.some((id) => cargos.has(id))) continue;
      if (!infringe(regra, message)) continue;

      const chave = `${message.guildId}:${regra.id}:${message.author.id}`;
      if ((pausa.get(chave) ?? 0) > Date.now()) return false;
      pausa.set(chave, Date.now() + PAUSA_MS);

      try {
        return await agir(db, regra, message);
      } catch (error) {
        console.error('Moderação automática:', regra.rule_type, error.code ?? error.name);
        return false;
      }
    }

    return false;
  };
}
