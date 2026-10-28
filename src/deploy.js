import { REST, Routes } from 'discord.js';

import { config } from './config.js';
import { definitions } from './commands/definitions.js';
import { shugoCommand } from './commands/shugo-definition.js';

const cfg = config();

const rest = new REST({
  version: '10',
  timeout: 15_000,
  retries: 1,
}).setToken(cfg.token);

async function publishCommands() {
  const globalShugo = shugoCommand.toJSON();

  // Disponível para instalações em servidores.
  globalShugo.integration_types = [0];

  // Utilizável somente dentro de servidores.
  globalShugo.contexts = [0];

  // Usa contexts no lugar da propriedade antiga.
  delete globalShugo.dm_permission;

  // Cria ou atualiza somente o /shugo global.
  // Preserva outros comandos globais da aplicação.
  await rest.post(
    Routes.applicationCommands(cfg.clientId),
    {
      body: globalShugo,
    },
  );

  console.log('Comando /shugo publicado globalmente.');

  // Mantém os comandos manuais no servidor original.
  // Atualiza cada comando sem apagar outros registros.
  for (const definition of definitions) {
    const command = definition.toJSON();

    if (command.name === globalShugo.name) {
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

  // Remove somente a antiga cópia local do /shugo.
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

  const localShugoCommands = guildCommands.filter(
    (command) =>
      command.name === globalShugo.name &&
      command.type === 1,
  );

  for (const command of localShugoCommands) {
    await rest.delete(
      Routes.applicationGuildCommand(
        cfg.clientId,
        cfg.guildId,
        command.id,
      ),
    );
  }

  if (localShugoCommands.length > 0) {
    console.log(
      'Cópia local do /shugo removida; será usada a versão global.',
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