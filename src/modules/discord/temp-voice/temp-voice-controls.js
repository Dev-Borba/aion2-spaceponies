import {
  MessageFlags,
  OverwriteType,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';
import {
  AvisoSala,
  baseDaSala,
  criarSalaPedida,
  salaDe,
  salaDoDono,
  salvarSala,
} from './temp-voice-runtime.js';

// Controles das salas de voz: botões do painel (temp-voice-panel.js) e /sala.
// Só o dono da sala (ou quem tem Gerenciar canais) pode mexer nela.

const P = PermissionFlagsBits;
const VER_ENTRAR = P.ViewChannel | P.Connect;
const DONO = P.ViewChannel | P.Connect | P.Speak | P.ManageChannels | P.MoveMembers;
const MABEL = P.ViewChannel | P.Connect | P.ManageChannels | P.MoveMembers;
const SEM_MENCAO = { parse: [] };

const BOTAO = /^mabel:voz:(trancar|destrancar|esconder|mostrar|nome|limite|permitir|bloquear|pegar|info)$/;
const CRIAR = /^mabel:voz:criar:([1-9]\d{0,18})$/;
const MODAL = /^mabel:voz-modal:(nome|limite):(\d{17,20})$/;
const SELECAO = /^mabel:voz-sel:(permitir|bloquear):(\d{17,20})$/;

const SEM_SALA =
  'Você não tem uma sala aberta. Entre no canal de criar sala, clique em **Criar sala** ou use **/sala criar**.';

// O Discord só deixa renomear um canal 2 vezes a cada 10 minutos.
const RENOMEAR_MS = 10 * 60_000;
const renomeios = new Map();

// Uma mudança por vez em cada sala, para as permissões não se atropelarem.
const filas = new Map();
function naFila(channelId, fn) {
  const p = (filas.get(channelId) ?? Promise.resolve()).catch(() => {}).then(fn);
  filas.set(channelId, p);
  const limpar = () => {
    if (filas.get(channelId) === p) filas.delete(channelId);
  };
  p.then(limpar, limpar);
  return p;
}

/* ───────── Qual sala e quem pode ───────── */

function acharSala(guild, userId, channelId) {
  if (salaDe(channelId)) return channelId;
  const voz = guild.voiceStates.cache.get(userId)?.channelId;
  if (salaDe(voz)) return voz;
  return salaDoDono(guild.id, userId);
}

function podeMandar(sala, member) {
  return sala.ownerId === member.id || member.permissions.has(P.ManageChannels);
}

/** Sala e canal, conferindo se quem pediu pode mexer. */
function salaParaMexer(guild, member, channelId, { soDono = true } = {}) {
  const sala = salaDe(channelId);
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (!sala || !channel || sala.guildId !== guild.id) throw new AvisoSala(channelId ? 'Essa sala não existe mais.' : SEM_SALA);
  if (soDono && !podeMandar(sala, member)) {
    throw new AvisoSala(`Só o dono de ${channel} pode fazer isso. Se o dono saiu, use **Pegar sala**.`);
  }
  return { sala, channel };
}

function conferirPermissao(guild, channel) {
  const me = guild.members.me;
  if (channel.permissionsFor(me)?.has([P.ManageChannels, P.ManageRoles])) return;
  avisarAdmin(guild.id, 'voice', `controles:${channel.parentId ?? 'servidor'}`, 'Salas de voz sem permissão',
    `Alguém tentou mexer na sala ${channel}, mas a MABEL precisa de **Gerenciar canais** e **Gerenciar permissões** nas salas${channel.parent ? ` (categoria **${channel.parent.name}**)` : ''}.`);
  throw new AvisoSala('A MABEL não tem permissão para mexer nesta sala. A administração já foi avisada.');
}

function traduzirErro(guild, channel, error) {
  if (error instanceof AvisoSala) throw error;
  if (error?.code === 10003) throw new AvisoSala('Essa sala não existe mais.');
  if (error?.code === 50013 || error?.code === 50001) {
    avisarAdmin(guild.id, 'voice', `controles:${channel.parentId ?? 'servidor'}`, 'Salas de voz sem permissão',
      `A MABEL não conseguiu mudar a sala ${channel}. Ela precisa de **Gerenciar canais**, **Gerenciar permissões** e **Mover membros** nas salas.`);
    throw new AvisoSala('A MABEL não tem permissão para isso nesta sala. A administração já foi avisada.');
  }
  throw error;
}

/* ───────── Permissões da sala ───────── */

/**
 * Refaz as permissões da sala: cargos seguem a categoria (Ver/Conectar),
 * com Conectar negado se trancada e Ver negado se escondida.
 * `membros` muda as permissões de pessoas: id -> função(o) que devolve {allow, deny} ou null para tirar.
 */
async function refazer(guild, channel, estado, membros = new Map(), motivo = 'Controles da sala') {
  const lista = new Map();

  for (const o of channel.permissionOverwrites.cache.values()) {
    lista.set(o.id, { id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield });
  }

  // Cargos: Ver e Conectar voltam a ser os da categoria (ou do canal de criar, no tipo clonar).
  for (const o of lista.values()) {
    if (o.type !== OverwriteType.Role) continue;
    o.allow &= ~VER_ENTRAR;
    o.deny &= ~VER_ENTRAR;
  }
  for (const o of baseDaSala(guild, channel)?.permissionOverwrites.cache.values() ?? []) {
    if (o.type !== OverwriteType.Role) continue;
    const r = lista.get(o.id) ?? { id: o.id, type: OverwriteType.Role, allow: 0n, deny: 0n };
    r.allow |= o.allow.bitfield & VER_ENTRAR;
    r.deny |= o.deny.bitfield & VER_ENTRAR;
    lista.set(o.id, r);
  }
  if (!lista.has(guild.id)) lista.set(guild.id, { id: guild.id, type: OverwriteType.Role, allow: 0n, deny: 0n });

  const negar = (estado.locked ? P.Connect : 0n) | (estado.hidden ? P.ViewChannel : 0n);
  for (const o of lista.values()) {
    if (o.type !== OverwriteType.Role) continue;
    o.allow &= ~negar;
    o.deny |= negar;
  }

  // A MABEL sempre continua com acesso à sala.
  const me = guild.members.me.id;
  const mabel = lista.get(me) ?? { id: me, type: OverwriteType.Member, allow: 0n, deny: 0n };
  mabel.allow |= MABEL;
  mabel.deny &= ~MABEL;
  lista.set(me, mabel);

  for (const [id, mudar] of membros) {
    const novo = mudar(lista.get(id) ?? { id, type: OverwriteType.Member, allow: 0n, deny: 0n });
    if (novo) lista.set(id, novo);
    else lista.delete(id);
  }

  await channel.permissionOverwrites.set(
    [...lista.values()].filter((o) => o.type === OverwriteType.Role || o.allow || o.deny),
    motivo,
  );
}

const liberar = (bits) => (o) => ({ ...o, allow: o.allow | bits, deny: o.deny & ~bits });
const barrar = (bits) => (o) => ({ ...o, allow: o.allow & ~bits, deny: o.deny | bits });

/** Quem já está na sala continua podendo entrar de novo. */
function quemEsta(channel, bits) {
  const m = new Map();
  for (const membro of channel.members.values()) {
    if (!membro.user.bot) m.set(membro.id, liberar(bits));
  }
  return m;
}

/* ───────── Ações ───────── */

async function mudarEstado(db, guild, member, channelId, acao) {
  const { sala, channel } = salaParaMexer(guild, member, channelId);
  conferirPermissao(guild, channel);

  return naFila(channel.id, async () => {
    const estado = { locked: sala.locked, hidden: sala.hidden };
    let membros = new Map();
    let texto;

    if (acao === 'trancar') {
      estado.locked = true;
      membros = quemEsta(channel, P.Connect);
      texto = `🔒 ${channel} trancada. Só entra quem já está nela ou quem você permitir.`;
    } else if (acao === 'destrancar') {
      estado.locked = false;
      texto = `🔓 ${channel} destrancada.`;
    } else if (acao === 'esconder') {
      estado.hidden = true;
      membros = quemEsta(channel, P.ViewChannel);
      texto = `🙈 ${channel} escondida. Só vê quem já está nela ou quem você permitir.`;
    } else {
      estado.hidden = false;
      texto = `👀 ${channel} visível de novo.`;
    }

    await refazer(guild, channel, estado, membros).catch((e) => traduzirErro(guild, channel, e));
    await salvarSala(db, channel.id, estado);
    return texto;
  });
}

export function limparNome(texto) {
  return String(texto ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
}

async function renomear(guild, member, channelId, texto) {
  const { channel } = salaParaMexer(guild, member, channelId);
  const nome = limparNome(texto);
  if (!nome) throw new AvisoSala('Escreva um nome para a sala.');
  if (nome === channel.name) return `A sala já se chama **${nome}**.`;

  const agora = Date.now();
  const recentes = (renomeios.get(channel.id) ?? []).filter((t) => agora - t < RENOMEAR_MS);
  if (recentes.length >= 2) {
    const minutos = Math.ceil((RENOMEAR_MS - (agora - recentes[0])) / 60_000);
    throw new AvisoSala(`O Discord só deixa mudar o nome de uma sala 2 vezes a cada 10 minutos. Tente de novo em ${minutos} min.`);
  }

  return naFila(channel.id, async () => {
    await channel.setName(nome, `Nome mudado por ${member.user.tag ?? member.id}`).catch((e) => {
      if (e?.code === 50035) throw new AvisoSala('O Discord não aceitou esse nome. Tente outro.');
      return traduzirErro(guild, channel, e);
    });
    renomeios.set(channel.id, [...recentes, agora]);
    return `✏️ A sala agora se chama **${nome}**.`;
  });
}

export function lerLimite(texto) {
  const n = Number(String(texto ?? '').trim());
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new AvisoSala('O limite vai de 0 (sem limite) a 99 pessoas.');
  return n;
}

async function limitar(guild, member, channelId, valor) {
  const { channel } = salaParaMexer(guild, member, channelId);
  const n = lerLimite(valor);

  return naFila(channel.id, async () => {
    await channel.setUserLimit(n, 'Controles da sala').catch((e) => traduzirErro(guild, channel, e));
    return n ? `👥 Limite da sala: **${n}** pessoas.` : '👥 A sala está sem limite de pessoas.';
  });
}

async function permitirOuBloquear(db, guild, member, channelId, acao, ids) {
  const { sala, channel } = salaParaMexer(guild, member, channelId);
  conferirPermissao(guild, channel);
  const me = guild.members.me.id;
  const alvos = [...new Set(ids)].filter((id) => /^\d{17,20}$/.test(id)).slice(0, 10);
  const pulados = [];
  const membros = new Map();
  const tirar = [];

  for (const id of alvos) {
    if (id === me) {
      pulados.push('a MABEL');
      continue;
    }
    if (id === sala.ownerId) {
      pulados.push(`<@${id}> (dono da sala)`);
      continue;
    }

    if (acao === 'permitir') {
      membros.set(id, liberar(VER_ENTRAR));
      continue;
    }

    const alvo = await guild.members.fetch(id).catch(() => null);
    if (alvo?.permissions.has(P.ManageChannels)) {
      pulados.push(`<@${id}> (equipe do servidor)`);
      continue;
    }
    membros.set(id, barrar(VER_ENTRAR));
    if (alvo && channel.members.has(id)) tirar.push(alvo);
  }

  if (!membros.size) {
    throw new AvisoSala(pulados.length ? `Não dá para ${acao} ${pulados.join(', ')}.` : 'Escolha pelo menos uma pessoa.');
  }

  return naFila(channel.id, async () => {
    await refazer(guild, channel, sala, membros).catch((e) => traduzirErro(guild, channel, e));
    for (const alvo of tirar) {
      await alvo.voice.disconnect('Bloqueado pelo dono da sala').catch(() => {});
    }
    const nomes = [...membros.keys()].map((id) => `<@${id}>`).join(', ');
    const extra = pulados.length ? `\nNão mudei: ${pulados.join(', ')}.` : '';
    return acao === 'permitir'
      ? `✅ ${nomes} pode${membros.size > 1 ? 'm' : ''} ver e entrar em ${channel}.${extra}`
      : `⛔ ${nomes} não pode${membros.size > 1 ? 'm' : ''} mais ver nem entrar em ${channel}.${extra}`;
  });
}

async function passarSala(db, guild, channel, sala, novoDono, motivo) {
  const antigo = sala.ownerId;
  const membros = new Map([[novoDono, liberar(DONO)]]);
  // O dono antigo continua podendo entrar, mas sem controlar a sala.
  if (antigo) membros.set(antigo, (o) => ({ ...o, allow: (o.allow & ~DONO) | VER_ENTRAR, deny: o.deny & ~VER_ENTRAR }));
  await refazer(guild, channel, sala, membros, motivo).catch((e) => traduzirErro(guild, channel, e));
  await salvarSala(db, channel.id, { ownerId: novoDono });
}

async function pegar(db, guild, member, channelId) {
  const { sala, channel } = salaParaMexer(guild, member, channelId, { soDono: false });
  if (sala.ownerId === member.id) return `${channel} já é sua.`;
  if (!channel.members.has(member.id)) throw new AvisoSala(`Entre em ${channel} para poder pegar a sala.`);
  if (sala.ownerId && channel.members.has(sala.ownerId)) throw new AvisoSala(`O dono, <@${sala.ownerId}>, ainda está na sala.`);
  conferirPermissao(guild, channel);

  return naFila(channel.id, async () => {
    await passarSala(db, guild, channel, sala, member.id, `Sala pega por ${member.user.tag ?? member.id}`);
    return `👑 Agora ${channel} é sua.`;
  });
}

async function transferir(db, guild, member, channelId, userId) {
  const { sala, channel } = salaParaMexer(guild, member, channelId);
  if (userId === sala.ownerId) return `<@${userId}> já é dono de ${channel}.`;
  const alvo = channel.members.get(userId);
  if (!alvo || alvo.user.bot) throw new AvisoSala(`Só dá para passar a sala para alguém que está em ${channel}.`);
  conferirPermissao(guild, channel);

  return naFila(channel.id, async () => {
    await passarSala(db, guild, channel, sala, userId, `Sala passada por ${member.user.tag ?? member.id}`);
    return `👑 ${channel} agora é de ${alvo}.`;
  });
}

function info(guild, channelId) {
  const sala = salaDe(channelId);
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (!sala || !channel) throw new AvisoSala(channelId ? 'Essa sala não existe mais.' : SEM_SALA);
  const pessoas = channel.userLimit ? `${channel.members.size}/${channel.userLimit}` : `${channel.members.size} (sem limite)`;
  return [
    `🎙️ **${channel.name}** — ${channel}`,
    sala.ownerId
      ? `👑 Dono: <@${sala.ownerId}>${channel.members.has(sala.ownerId) ? '' : ' (fora da sala)'}`
      : '👑 Dono: ninguém ainda (quem entrar primeiro vira o dono)',
    `👥 Pessoas: ${pessoas}`,
    `${sala.locked ? '🔒 Trancada' : '🔓 Aberta'} · ${sala.hidden ? '🙈 Escondida' : '👀 Visível'}`,
  ].join('\n');
}

/* ───────── Respostas ───────── */

async function responder(interaction, texto) {
  const dados = { content: texto, allowedMentions: SEM_MENCAO };
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ ...dados, components: [] });
  } else {
    await interaction.reply({ ...dados, flags: MessageFlags.Ephemeral });
  }
}

const adiar = (interaction) => interaction.deferReply({ flags: MessageFlags.Ephemeral });

function janela(acao, channel) {
  const nome = acao === 'nome';
  return {
    custom_id: `mabel:voz-modal:${acao}:${channel.id}`,
    title: nome ? 'Nome da sala' : 'Limite de pessoas',
    components: [
      {
        type: 1,
        components: [
          {
            type: 4,
            custom_id: 'valor',
            label: nome ? 'Novo nome' : 'Quantas pessoas? (0 = sem limite)',
            style: 1,
            min_length: 1,
            max_length: nome ? 100 : 2,
            required: true,
            value: nome ? channel.name.slice(0, 100) : String(channel.userLimit ?? 0),
          },
        ],
      },
    ],
  };
}

function escolherPessoas(acao, channel) {
  return {
    content: acao === 'permitir'
      ? `Quem pode ver e entrar em ${channel}?`
      : `Quem não pode mais ver nem entrar em ${channel}? Quem estiver na sala será desconectado.`,
    components: [
      {
        type: 1,
        components: [
          {
            type: 5,
            custom_id: `mabel:voz-sel:${acao}:${channel.id}`,
            placeholder: 'Escolha até 10 pessoas',
            min_values: 1,
            max_values: 10,
          },
        ],
      },
    ],
    flags: MessageFlags.Ephemeral,
    allowedMentions: SEM_MENCAO,
  };
}

async function aoClicar(interaction, db) {
  const { guild, member } = interaction;
  const id = interaction.customId;

  const criar = id.match(CRIAR);
  if (criar) {
    await adiar(interaction);
    return responder(interaction, await criarSalaPedida(db, member, criar[1]));
  }

  const acao = id.match(BOTAO)?.[1];
  if (!acao) return responder(interaction, 'Este botão é antigo. Peça para a administração publicar o painel de novo.');
  const channelId = acharSala(guild, member.id, interaction.channelId);

  if (acao === 'info') return responder(interaction, info(guild, channelId));

  if (acao === 'pegar') {
    if (!channelId) throw new AvisoSala(SEM_SALA);
    await adiar(interaction);
    return responder(interaction, await pegar(db, guild, member, channelId));
  }

  const { channel } = salaParaMexer(guild, member, channelId);
  if (acao === 'nome' || acao === 'limite') return interaction.showModal(janela(acao, channel));
  if (acao === 'permitir' || acao === 'bloquear') return interaction.reply(escolherPessoas(acao, channel));

  await adiar(interaction);
  return responder(interaction, await mudarEstado(db, guild, member, channel.id, acao));
}

async function aoEnviarJanela(interaction, db) {
  const [, acao, channelId] = interaction.customId.match(MODAL);
  await adiar(interaction);
  const valor = interaction.fields.getTextInputValue('valor');
  return responder(
    interaction,
    acao === 'nome'
      ? await renomear(interaction.guild, interaction.member, channelId, valor)
      : await limitar(interaction.guild, interaction.member, channelId, valor),
  );
}

async function aoEscolher(interaction, db) {
  const [, acao, channelId] = interaction.customId.match(SELECAO);
  await interaction.deferUpdate();
  return responder(interaction, await permitirOuBloquear(db, interaction.guild, interaction.member, channelId, acao, interaction.values));
}

async function aoComando(interaction, db) {
  const { guild, member, options } = interaction;
  const sub = options.getSubcommand();
  await adiar(interaction);

  if (sub === 'criar') return responder(interaction, await criarSalaPedida(db, member));

  const channelId = acharSala(guild, member.id, interaction.channelId);
  if (!channelId && sub !== 'info') throw new AvisoSala(SEM_SALA);

  let texto;
  if (sub === 'info') texto = info(guild, channelId);
  else if (sub === 'pegar') texto = await pegar(db, guild, member, channelId);
  else if (sub === 'nome') texto = await renomear(guild, member, channelId, options.getString('nome', true));
  else if (sub === 'limite') texto = await limitar(guild, member, channelId, options.getInteger('pessoas', true));
  else if (sub === 'permitir' || sub === 'bloquear') {
    texto = await permitirOuBloquear(db, guild, member, channelId, sub, [options.getUser('membro', true).id]);
  } else if (sub === 'transferir') texto = await transferir(db, guild, member, channelId, options.getUser('membro', true).id);
  else texto = await mudarEstado(db, guild, member, channelId, sub);

  return responder(interaction, texto);
}

/** Devolve true quando a interação era das salas de voz. */
export async function handleTempVoiceInteraction(interaction, db) {
  let tratar;

  if (interaction.isChatInputCommand?.() && interaction.commandName === 'sala') tratar = aoComando;
  else if (interaction.isButton?.() && interaction.customId.startsWith('mabel:voz:')) tratar = aoClicar;
  else if (interaction.isModalSubmit?.() && MODAL.test(interaction.customId)) tratar = aoEnviarJanela;
  else if (interaction.isUserSelectMenu?.() && SELECAO.test(interaction.customId)) tratar = aoEscolher;
  else return false;

  if (!interaction.inGuild() || !interaction.guild || typeof interaction.member?.permissions?.has !== 'function') {
    await interaction.reply({ content: 'Isso só funciona dentro de um servidor.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }

  try {
    await tratar(interaction, db);
  } catch (error) {
    if (!(error instanceof AvisoSala)) console.error('Salas de voz (controles):', error.code ?? error.name);
    await responder(
      interaction,
      error instanceof AvisoSala ? error.message : 'Algo deu errado ao mexer na sala. Tente de novo em instantes.',
    ).catch(() => {});
  }

  return true;
}
