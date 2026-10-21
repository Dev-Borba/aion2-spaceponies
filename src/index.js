import {
  Client,
  GatewayIntentBits,
  Events,
  MessageFlags,
} from 'discord.js';

import { config } from './config.js';
import { connect } from './db/index.js';
import { handle } from './commands/handler.js';
import { handleShugo } from './commands/shugo-handler.js';
import { tick } from './services/alerts.js';
import { startShugoJobs } from './services/shugo-jobs.js';

const cfg = config();
const db = await connect(cfg.databaseUrl);

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  allowedMentions: { parse: [] },
});

let timer;
let currentPoll;
let stopShugoJobs;
let stopping = false;

async function runPoll() {
  try {
    await tick(db, client, cfg.guildId);
  } catch (error) {
    console.error('Agendador:', error.name);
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

  console.log('SpacePonies online • SA');

  poll();
  timer = setInterval(poll, 15_000);

  stopShugoJobs = startShugoJobs({
    db,
    client,
    guildId: cfg.guildId,
  });
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (stopping || !interaction.isChatInputCommand()) return;

  try {
    const handled = await handleShugo(
      interaction,
      db,
      cfg.guildId,
    );

    if (handled) return;

    await handle(interaction, db, cfg.guildId);
  } catch (error) {
    console.error('Interação:', error.name);

    const message = /^(Evento|ID|Dias|Horário|Bot precisa|Escolha)/
      .test(error.message)
      ? error.message
      : 'Não consegui concluir. Verifique a configuração e os logs.';

    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({
          content: message,
          embeds: [],
          components: [],
          allowedMentions: { parse: [] },
        });
      } else {
        await interaction.reply({
          content: message,
          flags: MessageFlags.Ephemeral,
          allowedMentions: { parse: [] },
        });
      }
    } catch {
      console.error('Não foi possível responder à interação.');
    }
  }
});

client.on(Events.Error, (error) => {
  console.error('Discord:', error.name);
});

async function stop(exitCode = 0) {
  if (stopping) return;

  stopping = true;
  clearInterval(timer);

  const shutdownTimeout = setTimeout(() => {
    console.error('Encerramento excedeu o tempo limite.');
    process.exit(1);
  }, 8_000);

  shutdownTimeout.unref();

  try {
    await Promise.all([
      currentPoll,
      stopShugoJobs?.(),
    ]);

    client.destroy();
    await db.end();
  } catch (error) {
    console.error('Encerramento:', error.name);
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
  console.error('Login do Discord:', error.name);
  await stop(1);
}