import {
  ActivityType,
  ChannelType,
  Events,
  OverwriteType,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';
import { painelDaSala } from './temp-voice-panel.js';

// Salas de voz temporárias (tabela temp_voice_configs, configurada no site ou pelo /configurar).
// Tipos (coluna mode):
//   padrao   → quem entra no canal de criar (ou clica em "Criar sala", ou usa /sala criar)
//              ganha uma sala própria, com as permissões da categoria;
//   clonar   → igual, mas a sala copia permissões, áudio e limite do canal de criar;
//   dinamico → sem canal de criar: sempre há uma sala vazia na categoria; quem entra
//              vira dono e outra sala vazia aparece. As vazias a mais somem.
// As salas são apagadas quando ficam vazias e ficam em temp_voice_channels para serem
// limpas mesmo depois de o bot reiniciar.

const P = PermissionFlagsBits;
const CACHE_MS = 30_000;
const ESPERA_MS = 5_000;
// Sala criada por botão/comando para quem não está em voz: some se ninguém entrar.
const PRAZO_ENTRAR_MS = 120_000;
// Salas dinâmicas abertas ao mesmo tempo, por configuração.
export const MAX_DINAMICAS = 25;
const DONO = [P.ViewChannel, P.Connect, P.Speak, P.ManageChannels, P.MoveMembers];
const MABEL = [P.ViewChannel, P.ManageChannels, P.MoveMembers, P.Connect];

const cache = new Map();
// channelId -> { guildId, ownerId, configId, locked, hidden, seq, baseId }
// baseId: canal cujas permissões de cargos a sala segue (o canal de criar, no tipo clonar).
const salas = new Map();
// Quem está sendo atendido agora, e quando pode criar de novo.
const ocupados = new Set();
const espera = new Map();
// Uma arrumação por vez em cada configuração dinâmica.
const arrumando = new Map();

/** Erro com texto para mostrar a quem pediu. */
export class AvisoSala extends Error {}

export async function configsDe(db, guildId) {
  let item = cache.get(guildId);

  if (!item || Date.now() - item.at > CACHE_MS) {
    item = {
      at: Date.now(),
      lista: db
        .query(
          `SELECT id::text AS id, mode, hub_channel_id, category_id, name_template, user_limit, room_panel
             FROM temp_voice_configs
            WHERE guild_id = $1 AND enabled
            ORDER BY id`,
          [guildId],
        )
        .then(({ rows }) => rows),
    };
    cache.set(guildId, item);
    item.lista.catch(() => cache.delete(guildId));
  }

  return item.lista;
}

export function clearTempVoiceCache(guildId = null) {
  if (guildId) cache.delete(guildId);
  else cache.clear();
}

export function salaDe(channelId) {
  return channelId ? salas.get(channelId) ?? null : null;
}

/** As salas abertas de uma configuração: [channelId, sala][] */
export function salasDaConfig(configId) {
  return [...salas].filter(([, s]) => s.configId === configId);
}

/** A sala aberta de quem é dono, neste servidor. */
export function salaDoDono(guildId, userId) {
  for (const [id, sala] of salas) {
    if (sala.guildId === guildId && sala.ownerId === userId) return id;
  }
  return null;
}

/** Canal cujas permissões de cargos a sala segue (categoria, ou o canal de criar no tipo clonar). */
export function baseDaSala(guild, channel) {
  const baseId = salas.get(channel.id)?.baseId;
  return (baseId && guild.channels.cache.get(baseId)) || channel.parent || null;
}

/** Guarda o novo estado da sala (dono, trancada, escondida). */
export async function salvarSala(db, channelId, mudancas) {
  const sala = salas.get(channelId);
  if (!sala) return;
  Object.assign(sala, mudancas);
  await db.query(
    'UPDATE temp_voice_channels SET owner_id = $2, locked = $3, hidden = $4 WHERE channel_id = $1',
    [channelId, sala.ownerId, sala.locked, sala.hidden],
  );
}

/* ───────── Nomes ───────── */

const ANIMAIS = ['Lobo', 'Raposa', 'Coruja', 'Panda', 'Tigre', 'Falcão', 'Golfinho', 'Urso', 'Coelho', 'Leão', 'Pinguim', 'Gato', 'Cervo', 'Águia', 'Lontra', 'Polvo', 'Tartaruga', 'Capivara', 'Arara', 'Onça'];
const CORES = ['Azul', 'Verde', 'Roxa', 'Laranja', 'Rosa', 'Amarela', 'Vermelha', 'Cinza', 'Dourada', 'Prata', 'Turquesa', 'Lilás', 'Coral', 'Vinho', 'Esmeralda', 'Safira'];
const sortear = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Variáveis aceitas no nome das salas (com os nomes em inglês também). */
export const VARIAVEIS = ['{nome}', '{jogo}', '{seq}', '{animal}', '{cor}'];

// A MABEL não liga a leitura de presença (intent GuildPresences), então hoje {jogo} vira "Geral".
// Se um dia ela for ligada, o jogo aparece sem mudar nada aqui.
function jogoDe(member) {
  const jogo = member?.presence?.activities?.find((a) => a.type === ActivityType.Playing)?.name;
  return jogo || 'Geral';
}

export function nomeDaSala(modelo, member, seq = 1) {
  // Sala dinâmica ainda sem dono: o modelo com nome de pessoa vira "Sala N · livre".
  if (!member && /\{(nome|username|user|jogo|game)\}/i.test(modelo)) return `Sala ${seq} · livre`;
  const nome = member ? member.displayName || member.user?.username || 'alguém' : 'alguém';
  const texto = String(modelo)
    .replace(/\{(nome|username|user)\}/gi, nome)
    .replace(/\{(jogo|game)\}/gi, () => jogoDe(member))
    .replace(/\{(seq|numero|número)\}/gi, String(seq))
    .replace(/\{(animal|animais|animals)\}/gi, () => sortear(ANIMAIS))
    .replace(/\{(cor|cores|colors?)\}/gi, () => sortear(CORES))
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 100);
  return texto || (member ? `Sala de ${nome}` : `Sala ${seq}`).slice(0, 100);
}

/** O menor número livre entre as salas abertas da configuração. */
function proximoSeq(configId) {
  const usados = new Set(salasDaConfig(configId).map(([, s]) => s.seq));
  let n = 1;
  while (usados.has(n)) n += 1;
  return n;
}

/* ───────── Criar e apagar ───────── */

async function apagarSala(db, channel, motivo) {
  salas.delete(channel.id);
  await db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channel.id]);
  await channel.delete(motivo).catch((error) => {
    // 10003 = o canal já não existe.
    if (error.code !== 10003) throw error;
  });
}

const valores = (o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield });

/** Onde a sala fica e de onde vêm as permissões. */
function lugarDaSala(guild, config) {
  const hub = config.hub_channel_id ? guild.channels.cache.get(config.hub_channel_id) : null;
  const categoria = config.category_id ? guild.channels.cache.get(config.category_id) : hub?.parent;
  const parent = categoria?.type === ChannelType.GuildCategory ? categoria : null;
  const clone = config.mode === 'clonar' && hub ? hub : null;
  return { hub, parent, clone };
}

/**
 * Cria a sala de voz (sem mover ninguém). Lança AvisoSala se a MABEL não puder.
 * `member` null = sala dinâmica vazia, ainda sem dono.
 */
async function abrirSala(db, member, config) {
  const guild = config.guild;
  const { parent, clone } = lugarDaSala(guild, config);
  if (config.mode === 'dinamico' && !parent) {
    avisarAdmin(guild.id, 'voice', `categoria:${config.id}`, 'Salas dinâmicas sem categoria',
      'A categoria das salas dinâmicas não existe mais. Escolha outra no site ou com **/configurar config**.');
    throw new AvisoSala('A categoria das salas não existe mais. A administração já foi avisada.');
  }

  const me = guild.members.me;
  const lugar = parent ? me.permissionsIn(parent) : me.permissions;

  if (!lugar.has(MABEL)) {
    const quem = member ? `${member} pediu uma sala, mas a MABEL` : 'A MABEL';
    avisarAdmin(guild.id, 'voice', `permissao:${config.id}`, 'Salas de voz sem permissão',
      `${quem} não pode criar salas ${parent ? `na categoria **${parent.name}**` : 'no servidor'}. Ela precisa de **Ver canal**, **Gerenciar canais**, **Mover membros** e **Conectar** ali.`);
    throw new AvisoSala('A MABEL não tem permissão para criar salas agora. A administração já foi avisada.');
  }

  // Permissões: as do canal de criar (clonar) ou as da categoria.
  // O dono ganha o controle da sala; a MABEL também ganha acesso, para cuidar da sala trancada ou escondida.
  const base = clone ?? parent;
  const overwrites = (base ? [...base.permissionOverwrites.cache.values()] : [])
    .filter((o) => o.id !== member?.id && o.id !== me.id)
    .map(valores);
  if (member) overwrites.push({ id: member.id, type: OverwriteType.Member, allow: DONO });
  overwrites.push({ id: me.id, type: OverwriteType.Member, allow: MABEL });

  const seq = proximoSeq(config.id);
  const opcoes = {
    name: nomeDaSala(config.name_template, member, seq),
    type: ChannelType.GuildVoice,
    parent: parent?.id ?? null,
    userLimit: config.user_limit || (clone?.userLimit ?? 0),
    permissionOverwrites: overwrites,
    reason: member ? `Sala temporária de ${member.user.tag ?? member.id}` : 'Sala dinâmica vazia',
  };
  if (clone) {
    opcoes.bitrate = clone.bitrate;
    if (clone.rtcRegion) opcoes.rtcRegion = clone.rtcRegion;
    if (clone.videoQualityMode) opcoes.videoQualityMode = clone.videoQualityMode;
  }

  const channel = await guild.channels.create(opcoes);

  salas.set(channel.id, {
    guildId: guild.id,
    ownerId: member?.id ?? null,
    configId: config.id,
    locked: false,
    hidden: false,
    seq,
    baseId: clone?.id ?? null,
  });
  await db.query(
    `INSERT INTO temp_voice_channels (channel_id, guild_id, config_id, owner_id, seq)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (channel_id) DO NOTHING`,
    [channel.id, guild.id, config.id, member?.id ?? null, seq],
  );

  if (member) mandarPainel(channel, config, member.id);
  return channel;
}

/** Botões de controle no chat da própria sala. */
function mandarPainel(channel, config, ownerId) {
  const me = channel.guild.members.me;
  if (config.room_panel !== false && channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) {
    channel.send(painelDaSala(ownerId)).catch(() => {});
  }
}

const comGuild = (config, guild) => ({ ...config, guild });

/* ───────── Salas dinâmicas ───────── */

function naFilaDaConfig(configId, fn) {
  const p = (arrumando.get(configId) ?? Promise.resolve()).catch(() => {}).then(fn);
  arrumando.set(configId, p);
  const limpar = () => {
    if (arrumando.get(configId) === p) arrumando.delete(configId);
  };
  p.then(limpar, limpar);
  return p;
}

/** A sala vazia que fica esperando volta ao normal: sem dono, aberta, visível, com o nome do modelo. */
async function zerarSala(db, guild, channel, sala, config) {
  if (!sala.ownerId && !sala.locked && !sala.hidden) return;
  const { parent } = lugarDaSala(guild, config);
  const me = guild.members.me;
  const overwrites = (parent ? [...parent.permissionOverwrites.cache.values()] : [])
    .filter((o) => o.id !== me.id)
    .map(valores);
  overwrites.push({ id: me.id, type: OverwriteType.Member, allow: MABEL });
  const edicao = { permissionOverwrites: overwrites, userLimit: config.user_limit, reason: 'Sala dinâmica vazia de novo' };
  const nome = nomeDaSala(config.name_template, null, sala.seq ?? 1);
  if (nome !== channel.name) edicao.name = nome;
  // Renomear tem limite no Discord; se falhar, tenta sem mudar o nome.
  await channel.edit(edicao).catch(() => channel.edit({ ...edicao, name: undefined }));
  await salvarSala(db, channel.id, { ownerId: null, locked: false, hidden: false });
}

/** Deixa exatamente uma sala vazia na configuração dinâmica (até o máximo de salas). */
export function arrumarDinamicas(db, guild, config) {
  return naFilaDaConfig(config.id, async () => {
    const abertas = [];
    for (const [id, sala] of salasDaConfig(config.id)) {
      const channel = guild.channels.cache.get(id);
      if (!channel) {
        salas.delete(id);
        await db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [id]);
        continue;
      }
      abertas.push({ channel, sala });
    }

    const vazias = abertas
      .filter(({ channel }) => channel.members.size === 0)
      .sort((a, b) => (a.sala.seq ?? 999) - (b.sala.seq ?? 999));

    if (!vazias.length) {
      if (abertas.length < MAX_DINAMICAS) await abrirSala(db, null, comGuild(config, guild)).catch((e) => {
        if (!(e instanceof AvisoSala)) throw e;
      });
      return;
    }

    for (const { channel } of vazias.slice(1)) await apagarSala(db, channel, 'Sala dinâmica vazia a mais');
    await zerarSala(db, guild, vazias[0].channel, vazias[0].sala, config);
  });
}

/** Alguém entrou numa sala dinâmica sem dono: vira o dono. */
async function assumirDinamica(db, member, channel, sala, config) {
  if (sala.ownerId || member.user.bot) return;
  sala.ownerId = member.id;
  await channel.permissionOverwrites
    .edit(member.id, { ViewChannel: true, Connect: true, Speak: true, ManageChannels: true, MoveMembers: true }, { reason: 'Dono da sala dinâmica', type: OverwriteType.Member })
    .catch(() => {});
  // Modelo com o nome de quem é dono: a sala ganha o nome agora.
  if (/\{(nome|username|user|jogo|game)\}/i.test(config.name_template)) {
    await channel.setName(nomeDaSala(config.name_template, member, sala.seq ?? 1), 'Dono da sala dinâmica').catch(() => {});
  }
  await salvarSala(db, channel.id, { ownerId: member.id });
  mandarPainel(channel, config, member.id);
}

/* ───────── Entrar e sair ───────── */

async function configDaSala(db, guildId, sala) {
  const lista = await configsDe(db, guildId);
  return lista.find((c) => c.id === sala.configId) ?? null;
}

async function conferirVazia(db, guild, channelId) {
  const sala = salas.get(channelId);
  if (!sala) return;
  const channel = guild.channels.cache.get(channelId);

  if (!channel) {
    salas.delete(channelId);
    await db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channelId]);
    return;
  }

  const config = await configDaSala(db, guild.id, sala);
  if (config?.mode === 'dinamico') {
    await arrumarDinamicas(db, guild, config);
    return;
  }

  if (channel.members.size === 0) {
    await apagarSala(db, channel, 'Sala temporária vazia');
  }
}

/** Quem entrou no canal de criar. */
async function criarPeloCanal(db, member, hub, config) {
  const guild = member.guild;
  const chave = `${guild.id}:${member.id}`;

  if (ocupados.has(chave)) return;

  // Já tem uma sala aberta? Volta para ela em vez de criar outra.
  const propria = guild.channels.cache.get(salaDoDono(guild.id, member.id));
  if (propria) {
    await member.voice.setChannel(propria, 'Voltando para a própria sala').catch(() => {});
    return;
  }

  // Evita criar várias salas seguidas: espera um pouco e tenta de novo
  // se a pessoa ainda estiver no canal de criar.
  const falta = (espera.get(chave) ?? 0) - Date.now();
  if (falta > 0) {
    setTimeout(() => {
      if (member.voice.channelId !== hub.id) return;
      criarPeloCanal(db, member, hub, config).catch((error) => {
        console.error('Salas temporárias:', error.code ?? error.name);
      });
    }, falta + 100).unref?.();
    return;
  }

  ocupados.add(chave);
  espera.set(chave, Date.now() + ESPERA_MS);

  try {
    const channel = await abrirSala(db, member, comGuild(config, guild)).catch((error) => {
      if (error instanceof AvisoSala) return null;
      throw error;
    });
    if (!channel) return;

    // A pessoa pode ter saído enquanto a sala era criada.
    const ok = member.voice.channelId === hub.id
      && (await member.voice.setChannel(channel, 'Sala temporária criada').then(() => true, () => false));

    if (!ok) await apagarSala(db, channel, 'Quem pediu a sala já saiu');
  } finally {
    ocupados.delete(chave);
  }
}

/** Uma sala dinâmica vazia da configuração (para mandar o link). */
function vaziaDinamica(guild, config) {
  for (const [id] of salasDaConfig(config.id)) {
    const channel = guild.channels.cache.get(id);
    if (channel && channel.members.size === 0) return channel;
  }
  return null;
}

/**
 * Sala pedida por botão ou por /sala criar.
 * Quem já está em voz é levado para a sala; quem não está tem 2 minutos para entrar.
 * Devolve o texto da resposta.
 */
export async function criarSalaPedida(db, member, configId = null) {
  const guild = member.guild;
  const lista = await configsDe(db, guild.id);
  const escolhida = configId ? lista.find((c) => c.id === configId) : lista.find((c) => c.mode !== 'dinamico') ?? lista[0];
  if (!escolhida) throw new AvisoSala('As salas de voz não estão ligadas neste servidor.');
  const config = comGuild(escolhida, guild);

  const emVoz = guild.voiceStates.cache.get(member.id)?.channel ?? null;
  const propria = guild.channels.cache.get(salaDoDono(guild.id, member.id));

  if (propria) {
    if (emVoz && emVoz.id !== propria.id) {
      await member.voice.setChannel(propria, 'Voltando para a própria sala').catch(() => {});
      return `Você já tem uma sala: ${propria}. Levei você de volta para ela.`;
    }
    return `Você já tem uma sala: ${propria}.`;
  }

  // Salas dinâmicas: a sala vazia já existe, é só entrar.
  if (config.mode === 'dinamico') {
    await arrumarDinamicas(db, guild, config);
    const vazia = vaziaDinamica(guild, config);
    if (!vazia) throw new AvisoSala('Todas as salas estão ocupadas agora. Tente de novo daqui a pouco.');
    if (emVoz) {
      const ok = await member.voice.setChannel(vazia, 'Entrou numa sala dinâmica').then(() => true, () => false);
      if (ok) return `Pronto! Levei você para ${vazia}. Ela é sua enquanto você estiver nela.`;
    }
    return `Entre em ${vazia}: quem entra primeiro vira o dono da sala.`;
  }

  const chave = `${guild.id}:${member.id}`;
  if (ocupados.has(chave) || (espera.get(chave) ?? 0) > Date.now()) {
    throw new AvisoSala('Calma! Espere alguns segundos antes de criar outra sala.');
  }

  ocupados.add(chave);
  espera.set(chave, Date.now() + ESPERA_MS);

  try {
    const channel = await abrirSala(db, member, config);

    if (emVoz) {
      const ok = await member.voice.setChannel(channel, 'Sala temporária criada').then(() => true, () => false);
      if (ok) return `Pronto! Levei você para ${channel}.`;
    }

    setTimeout(() => {
      conferirVazia(db, guild, channel.id).catch((error) => {
        console.error('Salas temporárias:', error.code ?? error.name);
      });
    }, PRAZO_ENTRAR_MS).unref?.();

    return `Sua sala está pronta: ${channel}. Entre nela em até 2 minutos, senão ela é apagada.`;
  } finally {
    ocupados.delete(chave);
  }
}

async function aoMudarDeVoz(db, oldState, newState) {
  if (oldState.channelId === newState.channelId) return;
  const guild = newState.guild ?? oldState.guild;

  if (newState.channelId && newState.member && !newState.member.user.bot) {
    const sala = salas.get(newState.channelId);
    if (sala) {
      const config = await configDaSala(db, guild.id, sala);
      if (config?.mode === 'dinamico' && newState.channel) {
        await assumirDinamica(db, newState.member, newState.channel, sala, config);
        await arrumarDinamicas(db, guild, config);
      }
    } else {
      const lista = await configsDe(db, guild.id);
      const config = lista.find((c) => c.hub_channel_id === newState.channelId);
      if (config && newState.channel) await criarPeloCanal(db, newState.member, newState.channel, config);
    }
  }

  if (oldState.channelId) await conferirVazia(db, guild, oldState.channelId);
}

/** Confere as configurações dinâmicas de um servidor (e apaga salas vazias de configurações desligadas). */
export async function arrumarServidor(db, guild) {
  const lista = await configsDe(db, guild.id);
  const ativas = new Set(lista.map((c) => c.id));

  for (const [id, sala] of [...salas]) {
    if (sala.guildId !== guild.id || ativas.has(sala.configId)) continue;
    const channel = guild.channels.cache.get(id);
    if (!channel || channel.members.size === 0) await conferirVazia(db, guild, id);
  }

  for (const config of lista) {
    if (config.mode === 'dinamico') await arrumarDinamicas(db, guild, config);
  }
}

/** Na partida: carrega as salas abertas e apaga as que ficaram vazias enquanto o bot estava fora. */
async function limparAoLigar(client, db) {
  const { rows } = await db.query(
    'SELECT channel_id, guild_id, config_id::text AS config_id, owner_id, locked, hidden, seq FROM temp_voice_channels',
  );

  for (const r of rows) {
    const guild = client.guilds.cache.get(r.guild_id);
    if (!guild) continue;
    const config = (await configsDe(db, guild.id).catch(() => [])).find((c) => c.id === r.config_id);
    salas.set(r.channel_id, {
      guildId: r.guild_id,
      ownerId: r.owner_id ?? null,
      configId: r.config_id,
      locked: r.locked === true,
      hidden: r.hidden === true,
      seq: r.seq ?? null,
      baseId: config?.mode === 'clonar' ? config.hub_channel_id : null,
    });
  }

  for (const guild of client.guilds.cache.values()) {
    for (const [id, sala] of [...salas]) {
      if (sala.guildId !== guild.id) continue;
      await conferirVazia(db, guild, id).catch((error) => {
        console.error('Salas temporárias (limpeza):', error.code ?? error.name);
      });
    }
    await arrumarServidor(db, guild).catch((error) => {
      console.error('Salas temporárias (dinâmicas):', error.code ?? error.name);
    });
  }
}

export function registerTempVoice(client, db) {
  client.once(Events.ClientReady, () => {
    limparAoLigar(client, db).catch((error) => {
      console.error('Salas temporárias (limpeza):', error.code ?? error.name);
    });

    // Configurações dinâmicas criadas ou mudadas pelo site entram em até 1 minuto.
    setInterval(() => {
      for (const guild of client.guilds.cache.values()) {
        arrumarServidor(db, guild).catch((error) => {
          console.error('Salas temporárias (dinâmicas):', error.code ?? error.name);
        });
      }
    }, 60_000).unref?.();
  });

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    aoMudarDeVoz(db, oldState, newState).catch((error) => {
      console.error('Salas temporárias:', error.code ?? error.name);
    });
  });

  client.on(Events.ChannelDelete, (channel) => {
    const sala = salas.get(channel.id);
    if (!sala) return;
    salas.delete(channel.id);
    db.query('DELETE FROM temp_voice_channels WHERE channel_id = $1', [channel.id])
      .then(() => (channel.guild ? arrumarServidor(db, channel.guild) : null))
      .catch((error) => {
        console.error('Salas temporárias:', error.code ?? error.name);
      });
  });
}
