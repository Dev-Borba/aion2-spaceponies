import { REST, Routes } from 'discord.js';
import { config } from './config.js';
import { definitions } from './commands/definitions.js';
import { shugoCommand } from './commands/shugo-definition.js';

const cfg = config();

const commands = [
  ...definitions,
  shugoCommand,
];

const rest = new REST({ version: '10' })
  .setToken(cfg.token);

await rest.put(
  Routes.applicationGuildCommands(
    cfg.clientId,
    cfg.guildId,
  ),
  {
    body: commands.map((command) => command.toJSON()),
  },
);

console.log(
  'Comandos publicados no servidor configurado, incluindo /shugo.',
);