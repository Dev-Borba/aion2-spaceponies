import {interagirRascunho} from './modules/discord/sorteios/rascunho-discord.js';
import {
  Client,
  GatewayIntentBits,
  Events,
  MessageFlags,
  Partials,
} from 'discord.js';

import { processSorteios, handleSorteio } from './modules/discord/sorteios/bot.js';
import { processAnnouncements } from './modules/discord/announcements/announcement-scheduler.js';
import { config } from './config.js';
import { connect } from './db/index.js';

import { handle } from './commands/handler.js';
import { handleShugo } from './commands/shugo-handler.js';
import { handlePt } from './commands/pt-handler.js';

import {
  handleModerationCases,
} from './commands/moderation-case-handler.js';

import {
  createAutoResponseHandler,
} from './modules/discord/auto-responses/auto-response-runtime.js';

import {
  handleWelcomeMember,
  handleWelcomeScreeningComplete,
} from './modules/discord/welcome/welcome-members.js';

import { handleLeaveMember } from './modules/discord/leave/leave-members.js';

import { handleRolePanelButton } from './modules/discord/roles/role-panel-buttons.js';

import { registerEventLogs } from './modules/discord/event-logs/event-log-runtime.js';

import { createModerationHandler } from './modules/discord/moderation/moderation-runtime.js';

import { registerTempVoice } from './modules/discord/temp-voice/temp-voice-runtime.js';
import { handleTempVoiceInteraction } from './modules/discord/temp-voice/temp-voice-controls.js';
import { handleTempVoiceSetup } from './modules/discord/temp-voice/temp-voice-setup.js';
import { handlePersonagem } from './modules/aion2/characters/character-search.js';

import { avisarAdmin, registerNotices } from './modules/discord/notices/notices.js';

import {
  handleTicketButton,
  handleTicketChannelDelete,
} from './modules/discord/tickets/ticket-buttons.js';

import { tick } from './modules/aion2/events/alerts.js';
import { startShugoJobs } from './modules/aion2/shugo/shugo-jobs.js';

// /advertir e /casos (registrados pelo npm run deploy).
const MODERATION_CASE_COMMANDS_ENABLED = true;

const cfg = config();
const db = await connect(cfg.databaseUrl);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    // Privilegiada: precisa estar ligada no portal de desenvolvedores
    // (Server Members Intent). Usada pelas boas-vindas e pelo cargo automático.
    GatewayIntentBits.GuildMembers,
    // Registros do servidor: banimentos, voz e emojis.
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildExpressions,
  ],

  // Sem isto, a saída de quem não está no cache (a maioria) não é avisada.
  // Message e Channel: avisam exclusões e edições de mensagens antigas.
  partials: [Partials.GuildMember, Partials.Message, Partials.Channel],

  allowedMentions: {
    parse: [],
  },
});

const activeInteractions = new Set();
const activeMessages = new Set();

const handleAutoResponse = createAutoResponseHandler({
  db,
});

const handleModeration = createModerationHandler({ db });

let timer;
let currentPoll;
let stopShugoJobs;
let stopping = false;

async function runPoll() {
  try {
    // Cronogramas manuais permanecem no servidor original.
    // O Shugo utiliza seu próprio agendador.
    const jobs=await Promise.allSettled([tick(db,client,cfg.guildId),processSorteios(db,client),processAnnouncements(db,client)]);
    for(const job of jobs)if(job.status==='rejected')console.error('Agendador:',job.reason?.message);
  } catch (error) {
    console.error(
      'Agendador manual:',
      error.name,
    );
  }
}

function poll() {
  if (stopping || currentPoll) return;

  currentPoll = runPoll().finally(() => {
    currentPoll = undefined;
  });
}

client.once(Events.ClientReady, () => {
  if (stopping) return;

  console.log(
    `Mabel online • SA • ${client.guilds.cache.size} servidores`,
  );

  poll();

  timer = setInterval(poll, 15_000);

  stopShugoJobs = startShugoJobs({
    db,
    client,
  });
});

async function processInteraction(interaction) {
  try {
    // Botões dos painéis de cargos publicados pelo site.
    if (await handleRolePanelButton(interaction, db)) return;

    // Botões dos tickets (abrir, fechar, reabrir e apagar).
    if (await handleTicketButton(interaction, db)) return;

    // /personagem: cartão do personagem do AION 2 (e a escolha quando há vários).
    if (await handlePersonagem(interaction)) return;

    // Salas de voz: /configurar (administração), botões do painel e /sala.
    if (await handleTempVoiceSetup(interaction, db)) return;
    if (await handleTempVoiceInteraction(interaction, db)) return;

    if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) &&
        interaction.customId.startsWith('sgedit:')) {
      return await interagirRascunho(interaction, db);
    }
    if(interaction.isChatInputCommand() && interaction.commandName==='sorteio') return await handleSorteio(interaction,db);
    // A PT recebe comandos e botões.
    const ptHandled = await handlePt(
      interaction,
      db,
    );

    if (ptHandled) return;

    // Os outros handlers recebem comandos de barra.
    if (!interaction.isChatInputCommand()) return;

    if (
      ['advertir', 'casos'].includes(
        interaction.commandName,
      )
    ) {
      if (!MODERATION_CASE_COMMANDS_ENABLED) {
        await interaction.reply({
          content:
            'Os comandos de advertências e casos ' +
            'ainda estão em preparação.',

          flags: MessageFlags.Ephemeral,

          allowedMentions: {
            parse: [],
          },
        });

        return;
      }

      await handleModerationCases(
        interaction,
        db,
      );

      return;
    }

    if (interaction.commandName === 'shugo') {
      if (!interaction.inGuild()) {
        await interaction.reply({
          content:
            'Use este comando dentro de um servidor Discord.',

          flags: MessageFlags.Ephemeral,

          allowedMentions: {
            parse: [],
          },
        });

        return;
      }

      const handled = await handleShugo(
        interaction,
        db,
        interaction.guildId,
      );

      if (handled) return;

      throw new Error(
        'Não foi possível identificar o comando Shugo.',
      );
    }

    // Preserva os comandos manuais existentes.
    await handle(
      interaction,
      db,
      cfg.guildId,
    );
  } catch (error) {
    console.error(
      'Interação:',
      error.name,
    );

    if (!interaction.isRepliable()) return;

    const errorMessage =
      typeof error.message === 'string'
        ? error.message
        : '';

    const message =
      /^(Evento|ID|Dias|Horário|Bot precisa|Escolha)/
        .test(errorMessage)
        ? errorMessage
        : 'Não consegui concluir. Verifique a configuração e os logs.';

    try {
      if (
        interaction.deferred ||
        interaction.replied
      ) {
        await interaction.editReply({
          content: message,
          embeds: [],
          components: [],

          allowedMentions: {
            parse: [],
          },
        });
      } else {
        await interaction.reply({
          content: message,
          flags: MessageFlags.Ephemeral,

          allowedMentions: {
            parse: [],
          },
        });
      }
    } catch {
      console.error(
        'Não foi possível responder à interação.',
      );
    }
  }
}

client.on(
  Events.InteractionCreate,
  (interaction) => {
    if (stopping) return;

    const task = processInteraction(interaction);

    activeInteractions.add(task);

    void task.then(
      () => {
        activeInteractions.delete(task);
      },
      (error) => {
        activeInteractions.delete(task);

        console.error(
          'Falha inesperada na interação:',
          error.name,
        );
      },
    );
  },
);

client.on(
  Events.MessageCreate,
  (message) => {
    if (stopping || !client.isReady()) return;

    // Limita o trabalho simultâneo em picos de mensagens.
    if (activeMessages.size >= 50) return;

    // Primeiro as regras de moderação; se a mensagem
    // foi removida, a resposta automática não responde.
    const task = handleModeration(message)
      .catch((error) => {
        console.error(
          'Moderação automática:',
          error.code ?? error.name,
        );
        return false;
      })
      .then((removida) =>
        removida ? undefined : handleAutoResponse(message),
      )
      .catch(
        (error) => {
          console.error(
            'Resposta automática:',
            error.code ?? error.name,
          );
        },
      );

    activeMessages.add(task);

    void task.then(() => {
      activeMessages.delete(task);
    });
  },
);

// Boas-vindas e cargo automático (configurados no site).
client.on(
  Events.GuildMemberAdd,
  (member) => {
    if (stopping || !client.isReady()) return;

    handleWelcomeMember(db, member).catch((error) => {
      console.error(
        'Boas-vindas:',
        error.code ?? error.name,
      );
    });
  },
);

// Em servidores com triagem, o cargo automático
// só entra quando o membro aceita as regras.
client.on(
  Events.GuildMemberUpdate,
  (previousMember, member) => {
    if (stopping || !client.isReady()) return;

    handleWelcomeScreeningComplete(
      db,
      previousMember,
      member,
    ).catch((error) => {
      console.error(
        'Boas-vindas (triagem):',
        error.code ?? error.name,
      );
    });
  },
);

// Despedidas (configuradas no site).
client.on(
  Events.GuildMemberRemove,
  (member) => {
    if (stopping || !client.isReady()) return;

    handleLeaveMember(db, member).catch((error) => {
      console.error(
        'Despedidas:',
        error.code ?? error.name,
      );
      const proprio = error.name === 'Error' && /^(A Mabel|O canal)/.test(error.message ?? '');
      avisarAdmin(member.guild.id, 'leave', 'envio', 'Despedida não foi enviada',
        `${proprio ? error.message : error.code === 10003 ? 'O canal de despedidas não existe mais.' : `Erro: ${error.code ?? error.name}.`} Confira **Despedidas** no site.`);
    });
  },
);

// Registros do servidor (entradas, saídas, mensagens, cargos, canais, voz...).
registerNotices(client, db);
registerEventLogs(client, db);
registerTempVoice(client, db);

client.on(Events.ChannelDelete, (channel) => {
  handleTicketChannelDelete(db, channel).catch((error) => {
    console.error('Tickets:', error.code ?? error.name);
  });
});

client.on(Events.Error, (error) => {
  console.error(
    'Discord:',
    error.name,
  );
});

async function stop(exitCode = 0) {
  if (stopping) return;

  stopping = true;

  clearInterval(timer);

  const shutdownTimeout = setTimeout(() => {
    console.error(
      'Encerramento excedeu o tempo limite.',
    );

    process.exit(1);
  }, 8_000);

  shutdownTimeout.unref();

  try {
    await Promise.all([
      currentPoll,
      stopShugoJobs?.(),
      ...activeInteractions,
      ...activeMessages,
    ]);

    client.destroy();

    await db.end();
  } catch (error) {
    console.error(
      'Encerramento:',
      error.name,
    );

    client.destroy();

    exitCode = 1;
  } finally {
    clearTimeout(shutdownTimeout);

    process.exit(exitCode);
  }
}

process.once('SIGINT', () => {
  void stop();
});

process.once('SIGTERM', () => {
  void stop();
});

try {
  await client.login(cfg.token);
} catch (error) {
  console.error(
    'Login do Discord:',
    error.name,
  );

  await stop(1);
}