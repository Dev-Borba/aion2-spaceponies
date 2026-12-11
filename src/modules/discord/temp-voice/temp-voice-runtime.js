import {
  ChannelType,
  Events,
  OverwriteType,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

// Salas de voz temporárias (configuradas no site, tabela temp_voice_configs).
// Quem entra no canal "criar sala" ganha uma sala própria e é levado para ela.
// A sala é apagada quando fica vazia. As salas abertas ficam em
// temp_voice_channels para serem limpas mesmo depois de o bot reiniciar.

const P = PermissionFlagsBits;
const CACHE_MS = 30_000;
const ESPERA_MS = 5_000;

const cache = new Map();
// channelId -> { guildId, ownerId, configId }
const salas = new Map();
// Quem está sendo atendido agora, e quando pode criar de novo.
const ocupados = new Set();
const espera = new Map();

async function configs(db, guildId) {
  let item = cache.get(guildId);

  if (!item || Date.now() - item.at > CACHE_MS) {
    item = {
      at: Date.now(),
      lista: db
        .query(
          `SELECT id::text AS id, hub_channel_id, category_id, name_template, user_limit
             FROM temp_voice_configs
            WHERE guild_id = $1 AND enabled`,
          [guildId],
        )
        .then(({ rows }) => rows),
    };
    cache.set(guildId, item);
    item.lista.catch(() => cache.delete(guildId));
  }

  return item.lista;
}

export function clearTempVoiceCache() {
  cache.clear();
}

export function nomeDaSala(modelo, member) {
  const nome = member.displayName || member.user?.username || 'alguém';
  const texto = modelo
    .replace(/\{nome\}/gi, nome)
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 100);
  return texto || `Sala de ${nome}`.slice(0, 100);
}

async function apagarSala(db, channel, motivo) {
  salas.delete(channel.id);
  await db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channel.id]);
  await channel.delete(motivo).catch((error) => {
    // 10003 = o canal já não existe.
    if (error.code !== 10003) throw error;
  });
}

async function conferirVazia(db, guild, channelId) {
  if (!salas.has(channelId)) return;
  const channel = guild.channels.cache.get(channelId);

  if (!channel) {
    salas.delete(channelId);
    await db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channelId]);
    return;
  }

  if (channel.members.size === 0) {
    await apagarSala(db, channel, 'Sala temporária vazia');
  }
}

async function criarSala(db, member, hub, config) {
  const guild = member.guild;
  const chave = `${guild.id}:${member.id}`;

  if (ocupados.has(chave)) return;

  // Já tem uma sala aberta? Volta para ela em vez de criar outra.
  for (const [id, sala] of salas) {
    if (sala.guildId === guild.id && sala.ownerId === member.id) {
      const existente = guild.channels.cache.get(id);
      if (existente) {
        await member.voice.setChannel(existente, 'Voltando para a própria sala').catch(() => {});
        return;
      }
    }
  }

  // Evita criar várias salas seguidas: espera um pouco e tenta de novo
  // se a pessoa ainda estiver no canal de criar.
  const falta = (espera.get(chave) ?? 0) - Date.now();
  if (falta > 0) {
    setTimeout(() => {
      if (member.voice.channelId !== hub.id) return;
      criarSala(db, member, hub, config).catch((error) => {
        console.error('Salas temporárias:', error.code ?? error.name);
      });
    }, falta + 100).unref?.();
    return;
  }

  ocupados.add(chave);
  espera.set(chave, Date.now() + ESPERA_MS);

  try {
    const categoria = config.category_id
      ? guild.channels.cache.get(config.category_id)
      : hub.parent;
    const parent = categoria?.type === ChannelType.GuildCategory ? categoria : null;
    const me = guild.members.me;
    const lugar = parent ? me.permissionsIn(parent) : me.permissions;

    if (!lugar.has([P.ViewChannel, P.ManageChannels, P.MoveMembers, P.Connect])) {
      avisarAdmin(guild.id, 'voice', `permissao:${config.id}`, 'Salas de voz sem permissão',
        `Alguém entrou em <#${hub.id}> para criar uma sala, mas a MABEL não pode criar salas ${parent ? `na categoria **${parent.name}**` : 'no servidor'}. Ela precisa de **Ver canal**, **Gerenciar canais**, **Mover membros** e **Conectar** ali.`);
      return;
    }

    // Copia as permissões da categoria e dá ao dono o controle da sala.
    const overwrites = parent
      ? parent.permissionOverwrites.cache.map((o) => ({
          id: o.id,
          type: o.type,
          allow: o.allow.bitfield,
          deny: o.deny.bitfield,
        }))
      : [];
    const semDono = overwrites.filter((o) => o.id !== member.id);
    semDono.push({
      id: member.id,
      type: OverwriteType.Member,
      allow: [P.ViewChannel, P.Connect, P.Speak, P.ManageChannels, P.MoveMembers],
    });

    const channel = await guild.channels.create({
      name: nomeDaSala(config.name_template, member),
      type: ChannelType.GuildVoice,
      parent: parent?.id ?? null,
      userLimit: config.user_limit,
      permissionOverwrites: semDono,
      reason: `Sala temporária de ${member.user.tag ?? member.id}`,
    });

    salas.set(channel.id, { guildId: guild.id, ownerId: member.id, configId: config.id });
    await db.query(
      `INSERT INTO temp_voice_channels (channel_id, guild_id, config_id, owner_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (channel_id) DO NOTHING`,
      [channel.id, guild.id, config.id, member.id],
    );

    // A pessoa pode ter saído enquanto a sala era criada.
    const ok = member.voice.channelId === hub.id
      && (await member.voice.setChannel(channel, 'Sala temporária criada').then(() => true, () => false));

    if (!ok) await apagarSala(db, channel, 'Quem pediu a sala já saiu');
  } finally {
    ocupados.delete(chave);
  }
}

async function aoMudarDeVoz(db, oldState, newState) {
  if (oldState.channelId === newState.channelId) return;
  const guild = newState.guild ?? oldState.guild;

  if (newState.channelId && newState.member && !newState.member.user.bot) {
    const lista = await configs(db, guild.id);
    const config = lista.find((c) => c.hub_channel_id === newState.channelId);
    if (config && newState.channel) await criarSala(db, newState.member, newState.channel, config);
  }

  if (oldState.channelId) await conferirVazia(db, guild, oldState.channelId);
}

/** Na partida: carrega as salas abertas e apaga as que ficaram vazias enquanto o bot estava fora. */
async function limparAoLigar(client, db) {
  const { rows } = await db.query('SELECT channel_id, guild_id, config_id::text AS config_id, owner_id FROM temp_voice_channels');

  for (const r of rows) {
    const guild = client.guilds.cache.get(r.guild_id);
    if (!guild) continue;
    salas.set(r.channel_id, { guildId: r.guild_id, ownerId: r.owner_id, configId: r.config_id });
    await conferirVazia(db, guild, r.channel_id).catch((error) => {
      console.error('Salas temporárias (limpeza):', error.code ?? error.name);
    });
  }
}

export function registerTempVoice(client, db) {
  client.once(Events.ClientReady, () => {
    limparAoLigar(client, db).catch((error) => {
      console.error('Salas temporárias (limpeza):', error.code ?? error.name);
    });
  });

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    aoMudarDeVoz(db, oldState, newState).catch((error) => {
      console.error('Salas temporárias:', error.code ?? error.name);
    });
  });

  client.on(Events.ChannelDelete, (channel) => {
    if (!salas.has(channel.id)) return;
    salas.delete(channel.id);
    db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channel.id]).catch((error) => {
      console.error('Salas temporárias:', error.code ?? error.name);
    });
  });
}
