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

const cfg = config();
const db = await connect(cfg.databaseUrl);

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  allowedMentions: { parse: [] },
});

let timer;
let running = false;

async function poll() {
  if (running) return;

  running = true;

  try {
    await tick(db, client, cfg.guildId);
  } catch (error) {
    console.error('Agendador:', error.name);
  } finally {
    running = false;
  }
}

client.once(Events.ClientReady, () => {
  console.log('SpacePonies online • SA');

  void poll();
  timer = setInterval(poll, 15_000);
});

client.on(Events.InteractionCreate, async (interaction) => {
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

async function stop() {
  clearInterval(timer);
  client.destroy();
  await db.end();
  process.exit(0);
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);

await client.login(cfg.token);