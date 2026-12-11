import {
  REST,
  Routes,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
} from 'discord.js';

import { config } from './config.js';
import { sorteioCommand } from './modules/discord/sorteios/bot.js';
import { definitions } from './commands/definitions.js';
import { shugoCommand } from './commands/shugo-definition.js';
import { ptCommand } from './commands/pt-definition.js';
import { moderationCaseCommands } from './commands/moderation-case-definition.js';
import { salaCommand } from './commands/sala-definition.js';
import { configurarCommand } from './commands/configurar-definition.js';
import { personagemCommand } from './commands/personagem-definition.js';

const cfg = config();

const rest = new REST({
  version: '10',
  timeout: 15_000,
  retries: 1,
}).setToken(cfg.token);

async function publishCommands() {
  const globalDefinitions = [
    shugoCommand,
    ptCommand,
    sorteioCommand,
    ...moderationCaseCommands,
    salaCommand,
    configurarCommand,
    personagemCommand,
  ];

  const globalNames = new Set();

  for (const definition of globalDefinitions) {
    const command = definition.toJSON();

    command.integration_types = [
      ApplicationIntegrationType.GuildInstall,
    ];

    command.contexts = [
      InteractionContextType.Guild,
    ];

    delete command.dm_permission;

    // Cria ou atualiza este comando.
    // Preserva os demais comandos globais.
    await rest.post(
      Routes.applicationCommands(cfg.clientId),
      {
        body: command,
      },
    );

    globalNames.add(command.name);

    console.log(
      `Comando /${command.name} publicado globalmente.`,
    );
  }

  // Mantém os comandos manuais no servidor original.
  for (const definition of definitions) {
    const command = definition.toJSON();

    if (globalNames.has(command.name)) {
      continue;
    }

    await rest.post(
      Routes.applicationGuildCommands(
        cfg.clientId,
        cfg.guildId,
      ),
      {
        body: command,
      },
    );
  }

  console.log(
    'Comandos manuais atualizados no servidor original.',
  );

  // Remove cópias locais dos comandos agora globais.
  const guildCommands = await rest.get(
    Routes.applicationGuildCommands(
      cfg.clientId,
      cfg.guildId,
    ),
  );

  if (!Array.isArray(guildCommands)) {
    throw new Error(
      'O Discord retornou uma lista de comandos inválida.',
    );
  }

  const localCopies = guildCommands.filter(
    (command) =>
      command.type === ApplicationCommandType.ChatInput &&
      globalNames.has(command.name),
  );

  for (const command of localCopies) {
    await rest.delete(
      Routes.applicationGuildCommand(
        cfg.clientId,
        cfg.guildId,
        command.id,
      ),
    );

    console.log(
      `Cópia local do /${command.name} removida; ` +
        'será usada a versão global.',
    );
  }

  console.log('Publicação de comandos concluída.');
}

try {
  await publishCommands();
} catch (error) {
  console.error(
    'Falha na publicação dos comandos:',
    error.name,
    error.status ?? '',
  );

  process.exitCode = 1;
}