import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import {
  arrumarServidor,
  clearTempVoiceCache,
  salaDe,
} from './temp-voice-runtime.js';

// /configurar — a administração monta as salas de voz pelo Discord.
// Grava em temp_voice_configs, a mesma tabela que o site usa (portal/src/lib/data/temp-voice.ts).

const P = PermissionFlagsBits;
const MAX_CONFIGS = 10;
const SEM_MENCAO = { parse: [] };

export const TIPOS = { padrao: 'Padrão', clonar: 'Clonar o canal de criar', dinamico: 'Dinâmico' };

// Sugestões do /configurar predefinido (a pessoa também pode escrever o próprio modelo).
export const MODELOS = [
  'Sala de {nome}',
  '🐾 Sala {animal}',
  '🎨 Sala {cor}',
  'Sala {seq}',
  '#{seq} • {nome}',
  '🔊 {nome} e amigos',
];

class AvisoConfig extends Error {}

export function lerModelo(texto) {
  const t = String(texto ?? '');
  if (/[\u0000\r\n\t]/.test(t)) throw new AvisoConfig('O nome das salas deve ficar numa linha só.');
  const nome = t.trim();
  if (!nome || nome.length > 90) throw new AvisoConfig('O nome das salas deve ter entre 1 e 90 caracteres.');
  return nome;
}

function rotulo(c, guild) {
  const hub = c.hub_channel_id ? guild.channels.cache.get(c.hub_channel_id) : null;
  const cat = c.category_id ? guild.channels.cache.get(c.category_id) : null;
  const onde = c.mode === 'dinamico' ? `categoria ${cat?.name ?? '(apagada)'}` : `canal ${hub?.name ?? '(apagado)'}`;
  return `#${c.id} · ${TIPOS[c.mode] ?? c.mode} · ${onde} · ${c.name_template}${c.enabled ? '' : ' · desligada'}`.slice(0, 100);
}

async function todasAsConfigs(db, guildId) {
  const { rows } = await db.query(
    `SELECT id::text AS id, mode, hub_channel_id, category_id, name_template, user_limit, enabled, room_panel, revision
       FROM temp_voice_configs WHERE guild_id = $1 ORDER BY id`,
    [guildId],
  );
  return rows;
}

const auditar = (db, guildId, actorId, acao, detalhe) =>
  db.query('INSERT INTO audit (guild_id, actor, action, detail) VALUES ($1, $2, $3, $4)', [
    guildId,
    actorId,
    `tempvoice.settings.${acao}`,
    JSON.stringify({ ...detalhe, via: 'discord' }),
  ]);

/* ───────── Canal de criar ───────── */

function conferirLugar(guild, categoria) {
  const me = guild.members.me;
  const lugar = categoria ? me.permissionsIn(categoria) : me.permissions;
  if (!lugar.has([P.ViewChannel, P.ManageChannels, P.MoveMembers, P.Connect])) {
    throw new AvisoConfig(
      `A MABEL precisa de **Ver canal**, **Gerenciar canais**, **Mover membros** e **Conectar** ${categoria ? `na categoria **${categoria.name}**` : 'no servidor'} para criar as salas.`,
    );
  }
}

/** Usa o canal escolhido ou cria um "➕ Criar sala". Devolve [canal, criadoAgora]. */
async function canalDeCriar(db, guild, escolhido, categoria, usuario) {
  if (escolhido) {
    if (escolhido.type !== ChannelType.GuildVoice) throw new AvisoConfig('Escolha um canal de voz.');
    if (salaDe(escolhido.id)) throw new AvisoConfig(`${escolhido} é uma sala temporária. Escolha outro canal.`);
    const { rows } = await db.query('SELECT 1 FROM temp_voice_configs WHERE hub_channel_id = $1', [escolhido.id]);
    if (rows.length) throw new AvisoConfig(`${escolhido} já é um canal de criar sala.`);
    return [escolhido, false];
  }
  const canal = await guild.channels.create({
    name: '➕ Criar sala',
    type: ChannelType.GuildVoice,
    parent: categoria?.id ?? null,
    reason: `Canal de criar sala (/configurar, por ${usuario.tag ?? usuario.id})`,
  });
  return [canal, true];
}

/* ───────── Subcomandos ───────── */

const COMO = {
  padrao: (hub) => `Quem entrar em ${hub} ganha uma sala própria, que some quando fica vazia.`,
  clonar: (hub) => `Quem entrar em ${hub} ganha uma sala que copia as permissões, o áudio e o limite desse canal.`,
  dinamico: (_, cat) => `A MABEL vai deixar sempre uma sala vazia na categoria **${cat.name}**. Quem entra vira dono e aparece outra vazia; as vazias a mais somem.`,
};

async function criar(db, interaction, mode, modelo) {
  const { guild, options, user } = interaction;
  const categoria = options.getChannel('categoria') ?? null;
  const escolhido = mode === 'dinamico' ? null : options.getChannel('canal') ?? null;
  const userLimit = options.getInteger('limite') ?? 0;
  const nameTemplate = lerModelo(modelo);

  const existentes = await todasAsConfigs(db, guild.id);
  if (existentes.length >= MAX_CONFIGS) throw new AvisoConfig(`Este servidor já tem ${MAX_CONFIGS} configurações de salas. Remova uma com **/configurar remover**.`);

  const lugarFinal = categoria ?? escolhido?.parent ?? null;
  conferirLugar(guild, lugarFinal);

  let hub = null;
  let criado = false;
  if (mode !== 'dinamico') [hub, criado] = await canalDeCriar(db, guild, escolhido, categoria, user);

  let row;
  try {
    ({ rows: [row] } = await db.query(
      `INSERT INTO temp_voice_configs (guild_id, mode, hub_channel_id, category_id, name_template, user_limit, enabled, room_panel, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE, $7, $7)
       RETURNING id::text AS id`,
      [guild.id, mode, hub?.id ?? null, categoria?.id ?? null, nameTemplate, userLimit, user.id],
    ));
  } catch (error) {
    if (criado) await hub.delete('Configuração não foi salva').catch(() => {});
    if (error.code === '23505') throw new AvisoConfig('Esse canal já é um canal de criar sala.');
    throw error;
  }

  await auditar(db, guild.id, user.id, 'create', { configId: row.id, mode, hubChannelId: hub?.id ?? null, categoryId: categoria?.id ?? null, nameTemplate, userLimit });
  clearTempVoiceCache(guild.id);
  if (mode === 'dinamico') await arrumarServidor(db, guild);

  return [
    `✅ Salas configuradas (**${TIPOS[mode]}**, #${row.id}).`,
    COMO[mode](hub, categoria),
    `Nome das salas: \`${nameTemplate}\`${userLimit ? ` · até ${userLimit} pessoas` : ''}.`,
    'O dono controla a sala pelos botões no chat dela ou pelo **/sala**. Para mudar algo, use **/configurar config** ou o site.',
  ].join('\n');
}

async function mudar(db, interaction) {
  const { guild, options, user } = interaction;
  const id = options.getString('config', true);
  const c = (await todasAsConfigs(db, guild.id)).find((x) => x.id === id);
  if (!c) throw new AvisoConfig('Não achei essa configuração. Use **/configurar listar** para ver as que existem.');

  const novo = { ...c };
  const mudou = [];
  const nome = options.getString('nome');
  if (nome !== null) {
    novo.name_template = lerModelo(nome);
    mudou.push(`nome \`${novo.name_template}\``);
  }
  const limite = options.getInteger('limite');
  if (limite !== null) {
    novo.user_limit = limite;
    mudou.push(limite ? `limite ${limite}` : 'sem limite');
  }
  const categoria = options.getChannel('categoria');
  if (categoria) {
    conferirLugar(guild, categoria);
    novo.category_id = categoria.id;
    mudou.push(`categoria ${categoria.name}`);
  }
  const ligado = options.getBoolean('ligado');
  if (ligado !== null) {
    novo.enabled = ligado;
    mudou.push(ligado ? 'ligada' : 'desligada');
  }
  const botoes = options.getBoolean('botoes');
  if (botoes !== null) {
    novo.room_panel = botoes;
    mudou.push(botoes ? 'com botões no chat' : 'sem botões no chat');
  }
  const tipo = options.getString('tipo');
  if (tipo !== null) {
    if (c.mode === 'dinamico') throw new AvisoConfig('Salas dinâmicas não mudam de tipo. Remova e crie de novo, se precisar.');
    novo.mode = tipo;
    mudou.push(`tipo ${TIPOS[tipo]}`);
  }
  if (!mudou.length) throw new AvisoConfig('Escolha pelo menos uma coisa para mudar.');

  const { rowCount } = await db.query(
    `UPDATE temp_voice_configs
        SET mode = $3, category_id = $4, name_template = $5, user_limit = $6, enabled = $7, room_panel = $8,
            updated_by = $9, updated_at = NOW(), revision = revision + 1
      WHERE guild_id = $1 AND id = $2 AND revision = $10`,
    [guild.id, id, novo.mode, novo.category_id, novo.name_template, novo.user_limit, novo.enabled, novo.room_panel, user.id, c.revision],
  );
  if (!rowCount) throw new AvisoConfig('Alguém mudou esta configuração agora mesmo. Tente de novo.');

  await auditar(db, guild.id, user.id, 'update', { configId: id, before: c, after: novo });
  clearTempVoiceCache(guild.id);
  await arrumarServidor(db, guild);
  return `✅ Configuração #${id} atualizada: ${mudou.join(', ')}. Vale para as próximas salas.`;
}

async function listar(db, guild) {
  const lista = await todasAsConfigs(db, guild.id);
  if (!lista.length) return 'Nenhuma configuração de salas ainda. Comece com **/configurar padrao** ou **/configurar dinamico**.';
  return lista
    .map((c) => {
      const hub = c.hub_channel_id ? `<#${c.hub_channel_id}>` : null;
      const cat = c.category_id ? `<#${c.category_id}>` : null;
      return [
        `**#${c.id} · ${TIPOS[c.mode] ?? c.mode}**${c.enabled ? '' : ' (desligada)'}`,
        hub ? `canal de criar ${hub}` : null,
        cat ? `categoria ${cat}` : null,
        `nome \`${c.name_template}\``,
        c.user_limit ? `até ${c.user_limit} pessoas` : 'sem limite',
        c.room_panel ? 'botões no chat' : 'sem botões no chat',
      ].filter(Boolean).join(' · ');
    })
    .join('\n');
}

async function remover(db, interaction) {
  const { guild, options, user } = interaction;
  const id = options.getString('config', true);
  const c = (await todasAsConfigs(db, guild.id)).find((x) => x.id === id);
  if (!c) throw new AvisoConfig('Não achei essa configuração. Use **/configurar listar** para ver as que existem.');

  await db.query('DELETE FROM temp_voice_configs WHERE guild_id = $1 AND id = $2', [guild.id, id]);
  await auditar(db, guild.id, user.id, 'delete', { config: c });
  clearTempVoiceCache(guild.id);

  let extra = '';
  if (options.getBoolean('apagar_canal') && c.hub_channel_id) {
    const hub = guild.channels.cache.get(c.hub_channel_id);
    const ok = hub ? await hub.delete(`/configurar remover, por ${user.tag ?? user.id}`).then(() => true, () => false) : true;
    extra = ok ? ' O canal de criar sala foi apagado.' : ' Não consegui apagar o canal de criar sala; apague à mão.';
  }
  await arrumarServidor(db, guild);
  return `🗑️ Configuração #${id} removida.${extra} As salas abertas somem quando ficarem vazias.`;
}

/* ───────── Entrada ───────── */

async function autocompletar(interaction, db) {
  const foco = interaction.options.getFocused(true);
  const texto = String(foco.value ?? '').toLowerCase();

  if (foco.name === 'modelo') {
    const lista = MODELOS.filter((m) => m.toLowerCase().includes(texto));
    const proprio = String(foco.value ?? '').trim();
    if (proprio && !lista.includes(proprio) && proprio.length <= 90) lista.unshift(proprio);
    return interaction.respond(lista.slice(0, 25).map((m) => ({ name: m, value: m })));
  }

  const lista = await todasAsConfigs(db, interaction.guildId);
  return interaction.respond(
    lista
      .map((c) => ({ name: rotulo(c, interaction.guild), value: c.id }))
      .filter((o) => o.name.toLowerCase().includes(texto))
      .slice(0, 25),
  );
}

async function responder(interaction, texto) {
  const dados = { content: texto.slice(0, 2000), allowedMentions: SEM_MENCAO };
  if (interaction.deferred || interaction.replied) await interaction.editReply(dados);
  else await interaction.reply({ ...dados, flags: MessageFlags.Ephemeral });
}

/** Devolve true quando a interação era do /configurar. */
export async function handleTempVoiceSetup(interaction, db) {
  if (interaction.commandName !== 'configurar') return false;
  if (!interaction.isChatInputCommand?.() && !interaction.isAutocomplete?.()) return false;

  if (!interaction.inGuild() || !interaction.guild) {
    if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => {});
    else await interaction.reply({ content: 'Isso só funciona dentro de um servidor.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }

  if (!interaction.memberPermissions?.has(P.ManageGuild)) {
    if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => {});
    else await responder(interaction, 'Só quem tem **Gerenciar servidor** pode configurar as salas.').catch(() => {});
    return true;
  }

  if (interaction.isAutocomplete()) {
    await autocompletar(interaction, db).catch(() => interaction.respond([]).catch(() => {}));
    return true;
  }

  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { options, guild } = interaction;
    const sub = options.getSubcommand();
    let texto;
    if (sub === 'padrao' || sub === 'clonar') texto = await criar(db, interaction, sub, options.getString('nome') ?? 'Sala de {nome}');
    else if (sub === 'dinamico') texto = await criar(db, interaction, 'dinamico', options.getString('nome') ?? 'Sala {seq}');
    else if (sub === 'predefinido') texto = await criar(db, interaction, 'padrao', options.getString('modelo', true));
    else if (sub === 'sequencia') texto = await criar(db, interaction, 'padrao', `${(options.getString('prefixo') ?? 'Sala').trim()} {seq}`);
    else if (sub === 'config') texto = await mudar(db, interaction);
    else if (sub === 'listar') texto = await listar(db, guild);
    else if (sub === 'remover') texto = await remover(db, interaction);
    else texto = 'Opção desconhecida.';
    await responder(interaction, texto);
  } catch (error) {
    if (!(error instanceof AvisoConfig)) console.error('Salas de voz (/configurar):', error.code ?? error.name);
    const texto = error instanceof AvisoConfig
      ? error.message
      : error?.code === 50013 || error?.code === 50001
        ? 'A MABEL não tem permissão para isso. Ela precisa de **Gerenciar canais** onde as salas vão ficar.'
        : 'Algo deu errado ao configurar as salas. Tente de novo em instantes.';
    await responder(interaction, texto).catch(() => {});
  }

  return true;
}
