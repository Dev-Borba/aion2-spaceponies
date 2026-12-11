import {
  AuditLogEvent,
  ChannelType,
  Events,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

// Registros do servidor: o site salva em event_log_configs e
// event_log_config_events quais eventos vão para qual canal
// (event-logs.js); aqui o bot escuta o Discord e envia cada evento.

const P = PermissionFlagsBits;
const CACHE_MS = 30_000;

const COR = {
  entrada: 0x248046,
  saida: 0xda373c,
  alteracao: 0xf0b232,
  neutro: 0x5865f2,
};

/* ───────── Configuração (com cache curto) ───────── */

const cache = new Map();

async function destinos(db, guildId, eventType) {
  let item = cache.get(guildId);

  if (!item || Date.now() - item.at > CACHE_MS) {
    item = {
      at: Date.now(),
      mapa: db
        .query(
          `SELECT e.event_type,
                  COALESCE(e.channel_id, c.default_channel_id) AS channel_id
             FROM event_log_configs c
             JOIN event_log_config_events e
               ON e.guild_id = c.guild_id AND e.config_id = c.id
            WHERE c.guild_id = $1 AND e.enabled`,
          [guildId],
        )
        .then(({ rows }) => {
          const mapa = new Map();

          for (const row of rows) {
            if (!row.channel_id) continue;
            if (!mapa.has(row.event_type)) mapa.set(row.event_type, new Set());
            mapa.get(row.event_type).add(row.channel_id);
          }

          return mapa;
        }),
    };
    cache.set(guildId, item);
    // Erro no banco: tenta de novo no próximo evento.
    item.mapa.catch(() => cache.delete(guildId));
  }

  return (await item.mapa).get(eventType) ?? new Set();
}

/** Usado pelos testes e quando o site salva (o cache expira sozinho em 30 s). */
export function clearEventLogCache(guildId) {
  if (guildId) cache.delete(guildId);
  else cache.clear();
}

/* ───────── Envio ───────── */

const cortar = (texto, max) => {
  const t = String(texto ?? '');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const quem = (user) =>
  user ? `<@${user.id}> (${cortar(user.username ?? user.tag ?? 'desconhecido', 60)})` : 'Desconhecido';

const canal = (ch) => (ch ? `<#${ch.id}> (${cortar(ch.name, 80)})` : 'Desconhecido');

function embed({ titulo, cor, descricao, campos = [], rodape, miniatura }) {
  return {
    title: cortar(titulo, 256),
    color: cor,
    ...(descricao ? { description: cortar(descricao, 4000) } : {}),
    fields: campos
      .filter((c) => c && c.value !== undefined && c.value !== null && c.value !== '')
      .slice(0, 25)
      .map((c) => ({
        name: cortar(c.name, 256),
        value: cortar(c.value, 1024),
        inline: Boolean(c.inline),
      })),
    ...(rodape ? { footer: { text: cortar(rodape, 2048) } } : {}),
    ...(miniatura ? { thumbnail: { url: miniatura } } : {}),
    timestamp: new Date().toISOString(),
  };
}

async function enviar(db, guild, eventType, dados, { pularCanal } = {}) {
  if (!guild) return;

  const alvos = await destinos(db, guild.id, eventType);
  if (alvos.size === 0) return;

  const me = guild.members.me;

  for (const id of alvos) {
    // Nunca registra um evento dentro do próprio canal onde ele aconteceu.
    if (id === pularCanal) continue;

    const ch =
      guild.channels.cache.get(id) ??
      (await guild.channels.fetch(id).catch(() => null));

    if (!ch?.isTextBased?.()) {
      avisarAdmin(guild.id, 'logs', `canal:${id}`, 'Logs sem canal',
        'Um canal escolhido para os logs não existe mais (ou não é de texto). Os eventos que iam para ele não estão sendo registrados. Escolha outro canal em **Logs** no site.');
      continue;
    }

    if (!me || !ch.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) {
      avisarAdmin(guild.id, 'logs', `permissao:${id}`, 'Logs sem permissão',
        `A MABEL não consegue escrever em <#${id}>. Ela precisa de **Ver canal**, **Enviar mensagens** e **Inserir links** nesse canal.`);
      continue;
    }

    await ch
      .send({ embeds: [embed(dados)], allowedMentions: { parse: [] } })
      .catch((error) => console.error('Logs:', eventType, error.code ?? error.name));
  }
}

/** Quem fez a ação, pelo registro de auditoria do Discord (se a MABEL puder ver). */
async function autorDaAcao(guild, tipo, alvoId) {
  if (!guild.members.me?.permissions.has(P.ViewAuditLog)) return null;

  // Pequena espera: o registro de auditoria às vezes chega depois do evento.
  await new Promise((r) => setTimeout(r, 1500));

  const logs = await guild
    .fetchAuditLogs({ type: tipo, limit: 5 })
    .catch(() => null);

  const entrada = logs?.entries.find(
    (e) => e.targetId === alvoId && Date.now() - e.createdTimestamp < 15_000,
  );

  return entrada ? { executor: entrada.executor, motivo: entrada.reason } : null;
}

/* ───────── Tradução dos eventos ───────── */

const tiposCanal = {
  [ChannelType.GuildText]: 'Texto',
  [ChannelType.GuildVoice]: 'Voz',
  [ChannelType.GuildCategory]: 'Categoria',
  [ChannelType.GuildAnnouncement]: 'Anúncios',
  [ChannelType.GuildStageVoice]: 'Palco',
  [ChannelType.GuildForum]: 'Fórum',
  [ChannelType.GuildMedia]: 'Mídia',
};

const simNao = (v) => (v ? 'sim' : 'não');
const mudou = (nome, antes, depois) =>
  antes === depois ? null : { name: nome, value: `${antes || '—'} → ${depois || '—'}` };

const overwrites = (ch) =>
  JSON.stringify(
    [...(ch.permissionOverwrites?.cache.values() ?? [])]
      .map((o) => [o.id, o.allow.bitfield.toString(), o.deny.bitfield.toString()])
      .sort(),
  );

function anexos(message) {
  const lista = [...(message.attachments?.values() ?? [])].map((a) => a.name);
  return lista.length ? lista.join(', ') : null;
}

export function registerEventLogs(client, db) {
  const seguro = (nome, fn) => (...args) => {
    Promise.resolve(fn(...args)).catch((error) => {
      console.error('Logs:', nome, error.code ?? error.name);
    });
  };

  /* Membros */

  client.on(
    Events.GuildMemberAdd,
    seguro('entrada', (member) =>
      enviar(db, member.guild, 'member_join', {
        titulo: 'Membro entrou',
        cor: COR.entrada,
        descricao: quem(member.user),
        campos: [
          { name: 'Conta criada', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Membros agora', value: String(member.guild.memberCount), inline: true },
        ],
        rodape: `ID: ${member.id}`,
        miniatura: member.user.displayAvatarURL?.({ size: 128 }),
      }),
    ),
  );

  client.on(
    Events.GuildMemberRemove,
    seguro('saida', async (member) => {
      const guild = member.guild;
      const user = member.user;
      const cargos = member.partial
        ? null
        : [...member.roles.cache.values()].filter((r) => r.id !== guild.id).map((r) => `<@&${r.id}>`).join(' ');

      await enviar(db, guild, 'member_leave', {
        titulo: 'Membro saiu',
        cor: COR.saida,
        descricao: quem(user),
        campos: [
          member.joinedTimestamp ? { name: 'Entrou', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true } : null,
          cargos ? { name: 'Cargos', value: cargos } : null,
        ],
        rodape: `ID: ${member.id}`,
      });

      // Expulsão: o Discord só avisa como saída; o registro de auditoria diz se foi expulso.
      if (!(await destinos(db, guild.id, 'member_kick')).size) return;
      const kick = await autorDaAcao(guild, AuditLogEvent.MemberKick, member.id);

      if (kick) {
        await enviar(db, guild, 'member_kick', {
          titulo: 'Membro expulso',
          cor: COR.saida,
          descricao: quem(user),
          campos: [
            { name: 'Por', value: quem(kick.executor), inline: true },
            { name: 'Motivo', value: kick.motivo || 'Sem motivo informado' },
          ],
          rodape: `ID: ${member.id}`,
        });
      }
    }),
  );

  client.on(
    Events.GuildBanAdd,
    seguro('ban', async (ban) => {
      if (!(await destinos(db, ban.guild.id, 'member_ban')).size) return;
      const autor = await autorDaAcao(ban.guild, AuditLogEvent.MemberBanAdd, ban.user.id);
      await enviar(db, ban.guild, 'member_ban', {
        titulo: 'Membro banido',
        cor: COR.saida,
        descricao: quem(ban.user),
        campos: [
          autor ? { name: 'Por', value: quem(autor.executor), inline: true } : null,
          { name: 'Motivo', value: autor?.motivo || ban.reason || 'Sem motivo informado' },
        ],
        rodape: `ID: ${ban.user.id}`,
      });
    }),
  );

  client.on(
    Events.GuildBanRemove,
    seguro('unban', async (ban) => {
      if (!(await destinos(db, ban.guild.id, 'member_unban')).size) return;
      const autor = await autorDaAcao(ban.guild, AuditLogEvent.MemberBanRemove, ban.user.id);
      await enviar(db, ban.guild, 'member_unban', {
        titulo: 'Banimento removido',
        cor: COR.entrada,
        descricao: quem(ban.user),
        campos: [autor ? { name: 'Por', value: quem(autor.executor), inline: true } : null],
        rodape: `ID: ${ban.user.id}`,
      });
    }),
  );

  client.on(
    Events.GuildMemberUpdate,
    seguro('membro', async (antes, depois) => {
      // Sem o estado anterior não dá para saber o que mudou.
      if (antes.partial) return;

      const guild = depois.guild;
      const base = { descricao: quem(depois.user), rodape: `ID: ${depois.id}` };

      if (antes.nickname !== depois.nickname) {
        await enviar(db, guild, 'member_nickname_update', {
          ...base,
          titulo: 'Apelido alterado',
          cor: COR.alteracao,
          campos: [mudou('Apelido', antes.nickname, depois.nickname)],
        });
      }

      if (antes.avatar !== depois.avatar) {
        await enviar(db, guild, 'member_avatar_update', {
          ...base,
          titulo: 'Avatar no servidor alterado',
          cor: COR.alteracao,
          miniatura: depois.displayAvatarURL?.({ size: 128 }),
        });
      }

      const ganhou = depois.roles.cache.filter((r) => !antes.roles.cache.has(r.id));
      const perdeu = antes.roles.cache.filter((r) => !depois.roles.cache.has(r.id));

      if (ganhou.size || perdeu.size) {
        await enviar(db, guild, 'member_roles_update', {
          ...base,
          titulo: 'Cargos do membro alterados',
          cor: COR.alteracao,
          campos: [
            ganhou.size ? { name: 'Recebeu', value: ganhou.map((r) => `<@&${r.id}>`).join(' ') } : null,
            perdeu.size ? { name: 'Perdeu', value: perdeu.map((r) => `<@&${r.id}>`).join(' ') } : null,
          ],
        });
      }

      const castigoAntes = antes.communicationDisabledUntilTimestamp ?? 0;
      const castigoDepois = depois.communicationDisabledUntilTimestamp ?? 0;
      const agora = Date.now();

      if (
        castigoDepois > agora &&
        castigoDepois !== castigoAntes &&
        (await destinos(db, guild.id, 'member_timeout_add')).size
      ) {
        const autor = await autorDaAcao(guild, AuditLogEvent.MemberUpdate, depois.id);
        await enviar(db, guild, 'member_timeout_add', {
          ...base,
          titulo: 'Castigo aplicado',
          cor: COR.saida,
          campos: [
            { name: 'Até', value: `<t:${Math.floor(castigoDepois / 1000)}:f>`, inline: true },
            autor ? { name: 'Por', value: quem(autor.executor), inline: true } : null,
            autor?.motivo ? { name: 'Motivo', value: autor.motivo } : null,
          ],
        });
      } else if (castigoAntes > agora && castigoDepois <= agora) {
        await enviar(db, guild, 'member_timeout_remove', {
          ...base,
          titulo: 'Castigo removido',
          cor: COR.entrada,
        });
      }
    }),
  );

  /* Mensagens */

  client.on(
    Events.MessageUpdate,
    seguro('edicao', async (antes, depois) => {
      if (!depois.guild || antes.partial) return;
      if (depois.partial) depois = await depois.fetch().catch(() => null);
      if (!depois || depois.author?.bot || depois.webhookId) return;
      // Edições sem mudança de texto (ex.: prévia de link carregando).
      if (antes.content === depois.content) return;

      await enviar(
        db,
        depois.guild,
        'message_edit',
        {
          titulo: 'Mensagem editada',
          cor: COR.alteracao,
          descricao: `${quem(depois.author)} em ${canal(depois.channel)}\n[Ir para a mensagem](${depois.url})`,
          campos: [
            { name: 'Antes', value: antes.content || '*(sem texto)*' },
            { name: 'Depois', value: depois.content || '*(sem texto)*' },
          ],
          rodape: `Mensagem: ${depois.id} • Autor: ${depois.author?.id}`,
        },
        { pularCanal: depois.channelId },
      );
    }),
  );

  client.on(
    Events.MessageDelete,
    seguro('exclusao', async (message) => {
      if (!message.guild || message.author?.bot || message.webhookId) return;

      // Mensagens antigas (de antes da MABEL ligar) não ficam guardadas: só dá para saber onde foi.
      const conhecida = !message.partial;

      await enviar(
        db,
        message.guild,
        'message_delete',
        {
          titulo: 'Mensagem excluída',
          cor: COR.saida,
          descricao: conhecida
            ? `${quem(message.author)} em ${canal(message.channel)}`
            : `Em ${canal(message.channel)}. A MABEL não tinha essa mensagem guardada, então o texto e o autor não estão disponíveis.`,
          campos: conhecida
            ? [
                { name: 'Texto', value: message.content || '*(sem texto)*' },
                { name: 'Anexos', value: anexos(message) },
              ]
            : [],
          rodape: `Mensagem: ${message.id}${conhecida ? ` • Autor: ${message.author?.id}` : ''}`,
        },
        { pularCanal: message.channelId },
      );
    }),
  );

  client.on(
    Events.MessageBulkDelete,
    seguro('exclusao-lote', async (mensagens, ch) => {
      if (!ch.guild) return;

      await enviar(
        db,
        ch.guild,
        'message_bulk_delete',
        {
          titulo: 'Mensagens excluídas em lote',
          cor: COR.saida,
          descricao: `${mensagens.size} mensagens em ${canal(ch)}`,
        },
        { pularCanal: ch.id },
      );
    }),
  );

  /* Cargos */

  const descreverCargo = (r) => `<@&${r.id}> (${cortar(r.name, 80)})`;

  client.on(
    Events.GuildRoleCreate,
    seguro('cargo-criado', (role) =>
      enviar(db, role.guild, 'role_create', {
        titulo: 'Cargo criado',
        cor: COR.entrada,
        descricao: descreverCargo(role),
        rodape: `ID: ${role.id}`,
      }),
    ),
  );

  client.on(
    Events.GuildRoleDelete,
    seguro('cargo-excluido', (role) =>
      enviar(db, role.guild, 'role_delete', {
        titulo: 'Cargo excluído',
        cor: COR.saida,
        descricao: cortar(role.name, 100),
        rodape: `ID: ${role.id}`,
      }),
    ),
  );

  client.on(
    Events.GuildRoleUpdate,
    seguro('cargo-alterado', async (antes, depois) => {
      const campos = [
        mudou('Nome', antes.name, depois.name),
        mudou('Cor', antes.hexColor, depois.hexColor),
        antes.hoist !== depois.hoist ? { name: 'Mostrar separado', value: `${simNao(antes.hoist)} → ${simNao(depois.hoist)}` } : null,
        antes.mentionable !== depois.mentionable ? { name: 'Pode ser mencionado', value: `${simNao(antes.mentionable)} → ${simNao(depois.mentionable)}` } : null,
        antes.permissions.bitfield !== depois.permissions.bitfield ? { name: 'Permissões', value: 'alteradas' } : null,
      ].filter(Boolean);

      // Mudanças só de posição acontecem em massa quando alguém reordena os cargos.
      if (!campos.length) return;

      await enviar(db, depois.guild, 'role_update', {
        titulo: 'Cargo alterado',
        cor: COR.alteracao,
        descricao: descreverCargo(depois),
        campos,
        rodape: `ID: ${depois.id}`,
      });
    }),
  );

  /* Canais */

  client.on(
    Events.ChannelCreate,
    seguro('canal-criado', (ch) =>
      ch.guild &&
      enviar(db, ch.guild, 'channel_create', {
        titulo: 'Canal criado',
        cor: COR.entrada,
        descricao: canal(ch),
        campos: [
          { name: 'Tipo', value: tiposCanal[ch.type] ?? 'Outro', inline: true },
          ch.parent ? { name: 'Categoria', value: cortar(ch.parent.name, 100), inline: true } : null,
        ],
        rodape: `ID: ${ch.id}`,
      }),
    ),
  );

  client.on(
    Events.ChannelDelete,
    seguro('canal-excluido', (ch) =>
      ch.guild &&
      enviar(
        db,
        ch.guild,
        'channel_delete',
        {
          titulo: 'Canal excluído',
          cor: COR.saida,
          descricao: `#${cortar(ch.name, 100)}`,
          campos: [
            { name: 'Tipo', value: tiposCanal[ch.type] ?? 'Outro', inline: true },
            ch.parent ? { name: 'Categoria', value: cortar(ch.parent.name, 100), inline: true } : null,
          ],
          rodape: `ID: ${ch.id}`,
        },
        { pularCanal: ch.id },
      ),
    ),
  );

  client.on(
    Events.ChannelUpdate,
    seguro('canal-alterado', async (antes, depois) => {
      if (!depois.guild) return;

      const campos = [
        mudou('Nome', antes.name, depois.name),
        mudou('Tópico', antes.topic ?? '', depois.topic ?? ''),
        mudou('Categoria', antes.parent?.name ?? '', depois.parent?.name ?? ''),
        antes.nsfw !== depois.nsfw ? { name: 'Conteúdo adulto', value: `${simNao(antes.nsfw)} → ${simNao(depois.nsfw)}` } : null,
        (antes.rateLimitPerUser ?? 0) !== (depois.rateLimitPerUser ?? 0)
          ? { name: 'Modo lento', value: `${antes.rateLimitPerUser ?? 0}s → ${depois.rateLimitPerUser ?? 0}s` }
          : null,
        (antes.userLimit ?? 0) !== (depois.userLimit ?? 0)
          ? { name: 'Limite de pessoas', value: `${antes.userLimit || 'sem limite'} → ${depois.userLimit || 'sem limite'}` }
          : null,
        overwrites(antes) !== overwrites(depois) ? { name: 'Permissões do canal', value: 'alteradas' } : null,
      ].filter(Boolean);

      // Mudanças só de posição acontecem em massa quando alguém arrasta os canais.
      if (!campos.length) return;

      await enviar(db, depois.guild, 'channel_update', {
        titulo: 'Canal alterado',
        cor: COR.alteracao,
        descricao: canal(depois),
        campos,
        rodape: `ID: ${depois.id}`,
      });
    }),
  );

  /* Voz */

  client.on(
    Events.VoiceStateUpdate,
    seguro('voz', async (antes, depois) => {
      const guild = depois.guild;
      const user = depois.member?.user ?? antes.member?.user;
      if (!user || user.bot) return;

      const base = { descricao: quem(user), rodape: `ID: ${user.id}` };

      if (!antes.channelId && depois.channelId) {
        return enviar(db, guild, 'voice_join', { ...base, titulo: 'Entrou na voz', cor: COR.entrada, campos: [{ name: 'Canal', value: canal(depois.channel) }] });
      }

      if (antes.channelId && !depois.channelId) {
        return enviar(db, guild, 'voice_leave', { ...base, titulo: 'Saiu da voz', cor: COR.saida, campos: [{ name: 'Canal', value: canal(antes.channel) }] });
      }

      if (antes.channelId !== depois.channelId) {
        return enviar(db, guild, 'voice_move', {
          ...base,
          titulo: 'Trocou de canal de voz',
          cor: COR.neutro,
          campos: [
            { name: 'De', value: canal(antes.channel), inline: true },
            { name: 'Para', value: canal(depois.channel), inline: true },
          ],
        });
      }

      if (antes.selfMute !== depois.selfMute || antes.serverMute !== depois.serverMute) {
        await enviar(db, guild, 'voice_mute_update', {
          ...base,
          titulo: 'Microfone alterado',
          cor: COR.neutro,
          campos: [
            { name: 'Canal', value: canal(depois.channel) },
            antes.selfMute !== depois.selfMute ? { name: 'Mutou a si mesmo', value: simNao(depois.selfMute), inline: true } : null,
            antes.serverMute !== depois.serverMute ? { name: 'Mutado pela staff', value: simNao(depois.serverMute), inline: true } : null,
          ],
        });
      }

      if (antes.selfDeaf !== depois.selfDeaf || antes.serverDeaf !== depois.serverDeaf) {
        await enviar(db, guild, 'voice_deaf_update', {
          ...base,
          titulo: 'Áudio alterado',
          cor: COR.neutro,
          campos: [
            { name: 'Canal', value: canal(depois.channel) },
            antes.selfDeaf !== depois.selfDeaf ? { name: 'Ensurdeceu a si mesmo', value: simNao(depois.selfDeaf), inline: true } : null,
            antes.serverDeaf !== depois.serverDeaf ? { name: 'Ensurdecido pela staff', value: simNao(depois.serverDeaf), inline: true } : null,
          ],
        });
      }
    }),
  );

  /* Servidor */

  client.on(
    Events.GuildUpdate,
    seguro('servidor', async (antes, depois) => {
      const campos = [
        mudou('Nome', antes.name, depois.name),
        antes.icon !== depois.icon ? { name: 'Ícone', value: 'alterado' } : null,
        antes.banner !== depois.banner ? { name: 'Banner', value: 'alterado' } : null,
        mudou('Descrição', antes.description ?? '', depois.description ?? ''),
        antes.verificationLevel !== depois.verificationLevel ? { name: 'Nível de verificação', value: `${antes.verificationLevel} → ${depois.verificationLevel}` } : null,
        mudou('Canal do sistema', antes.systemChannelId ? `<#${antes.systemChannelId}>` : '', depois.systemChannelId ? `<#${depois.systemChannelId}>` : ''),
        mudou('Canal de regras', antes.rulesChannelId ? `<#${antes.rulesChannelId}>` : '', depois.rulesChannelId ? `<#${depois.rulesChannelId}>` : ''),
      ].filter(Boolean);

      if (!campos.length) return;

      await enviar(db, depois, 'guild_update', {
        titulo: 'Servidor alterado',
        cor: COR.alteracao,
        campos,
        miniatura: depois.iconURL?.({ size: 128 }) ?? undefined,
      });
    }),
  );

  /* Emojis */

  const emojiTexto = (e) => `<${e.animated ? 'a' : ''}:${e.name}:${e.id}> \`:${e.name}:\``;

  client.on(
    Events.GuildEmojiCreate,
    seguro('emoji-criado', (e) =>
      enviar(db, e.guild, 'emoji_create', { titulo: 'Emoji criado', cor: COR.entrada, descricao: emojiTexto(e), rodape: `ID: ${e.id}` }),
    ),
  );

  client.on(
    Events.GuildEmojiDelete,
    seguro('emoji-excluido', (e) =>
      enviar(db, e.guild, 'emoji_delete', { titulo: 'Emoji excluído', cor: COR.saida, descricao: `\`:${e.name}:\``, rodape: `ID: ${e.id}` }),
    ),
  );

  client.on(
    Events.GuildEmojiUpdate,
    seguro('emoji-alterado', (antes, depois) =>
      antes.name !== depois.name &&
      enviar(db, depois.guild, 'emoji_update', {
        titulo: 'Emoji alterado',
        cor: COR.alteracao,
        descricao: emojiTexto(depois),
        campos: [mudou('Nome', antes.name, depois.name)],
        rodape: `ID: ${depois.id}`,
      }),
    ),
  );
}
