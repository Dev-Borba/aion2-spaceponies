# 🪐 SpacePonies — AION 2 Bot V1

Bot modular em JavaScript, discord.js, PostgreSQL e Docker para um servidor Discord da Legião SpacePonies, região América do Sul (SA).

## Funcionalidades

- `/agenda`: próximos 12 eventos válidos nos próximos sete dias.
- `/status`: situação dos alertas e dos cronogramas.
- `/painel`: publica um painel no Discord com botões persistentes de consulta. O conteúdo publicado é uma fotografia da agenda; os botões consultam dados atualizados, em resposta privada.
- `/alertas canal antecedencia ativo cargo`: configura canal, antecedência de 0 a 120 minutos, ativação e cargo opcional. Omitir cargo remove a menção.
- `/evento cadastrar nome tipo dias hora`: cadastro pendente, sem disparos.
- `/evento verificar id fonte evidencia validade`: registra conferência humana e ativa por 1 a 30 dias.
- `/evento listar` e `/evento pausar id`.

Tipos: `worldboss`, `abismo`, `shugo`, `outro`. Dias: 1=segunda a 7=domingo. Cada cadastro representa um horário semanal recorrente; para vários horários do mesmo evento, cadastre uma regra por horário.

Administração requer **Gerenciar Servidor**, conferido também durante a execução. Bot restrito a `DISCORD_GUILD_ID`; não precisa de Administrator ou Message Content Intent.

## Instalação com Docker

1. No [Discord Developer Portal](https://discord.com/developers/applications), crie o aplicativo e o bot. Guarde o token apenas no `.env` local.
2. Instale no servidor com escopos `bot` e `applications.commands`. Permissões do bot: Ver Canais, Enviar Mensagens e Inserir Links. Se usar cargo de notificação, torne esse cargo mencionável. Nunca configure `@everyone`.
3. Copie `.env.example` para `.env`; preencha token, ID do aplicativo, ID do servidor e uma senha forte do PostgreSQL. A senha do Compose precisa usar caracteres seguros para uma URL (por exemplo, uma sequência hexadecimal longa). O `DATABASE_URL` local não é usado pelo Compose.
4. Na pasta do projeto:

```bash
docker compose up -d --build
docker compose exec bot node src/deploy.js
docker compose logs -f bot
```

O registro substitui os comandos de servidor **deste aplicativo** pelo conjunto da V1. Use um aplicativo dedicado. PostgreSQL tem volume persistente e nenhuma porta exposta ao host. Não execute `docker compose down -v` se quiser preservar os dados.

## Desenvolvimento local

Requer Node.js >=24.17.0 e PostgreSQL disponível. Ajuste `DATABASE_URL` no `.env`.

```bash
npm ci
npm test
npm run deploy
npm start
```

O bot aplica o schema idempotente na inicialização com transação e lock. A conta do banco precisa criar tabelas neste schema. Arquivos de ambiente e dependências não entram na imagem nem no ZIP.

## Primeira configuração

1. Execute `/alertas`, escolhendo canal, antecedência e `ativo:false`.
2. Execute `/evento cadastrar` para cada horário confirmado no relógio de SA.
3. Confira no jogo SA ou em publicação autorizada: nome do evento, dias, horário e correspondência do fuso do servidor com São Paulo.
4. Execute `/evento verificar`, indicando fonte, servidor, data observada e evidência concreta. O bot registra sua declaração; **não verifica automaticamente a verdade da evidência**.
5. Consulte `/agenda` e publique `/painel`.
6. Ative `/alertas` com `ativo:true`.

Nenhum cronograma real é pré-carregado. Os horários em testes são fixtures fictícias. Evidências vencidas deixam de gerar agenda e alertas até nova conferência. Use validade curta após patches. Para corrigir uma regra, pause a anterior e cadastre outra; edição/exclusão pelo Discord fica para uma versão futura.

## Dados e limites

Não há scraping, consultas ao Questlog ou chamadas externas para obter dados de jogo. A V1 trabalha com agenda própria e não rastreia spawn real, mortes de chefes ou respawn variável. O fuso `America/Sao_Paulo` é uma convenção de cadastro que deve ser confrontada com o relógio do servidor SA.

Alertas são consultados a cada 15 segundos, com tolerância de 90 segundos. Após indisponibilidade maior, alertas antigos não são repostos. Chave única por evento, ocorrência e antecedência impede repetição entre réplicas. Alterar antecedência pode gerar outro alerta para a mesma ocorrência. Reservas com resultado ambíguo não são reenviadas automaticamente: a V1 prioriza evitar duplicação e pode perder um alerta se cair após reservar e antes de enviar. Consulte `deliveries` e os logs; não existe garantia de entrega exatamente uma vez pela API do Discord.

Configurações e mudanças de eventos têm auditoria transacional em `audit`. A agenda usa timestamps do Discord para exibição no fuso de cada leitor. Faça backups do volume PostgreSQL e mantenha o relógio do host sincronizado.

## Estrutura

```text
src/commands/   Definições slash e autorização
src/db/         Pool, schema e auditoria
src/services/   Recorrência, painel e entrega de alertas
src/index.js    Ciclo do cliente e agendador
src/deploy.js   Registro dos comandos
 test/          Testes de regras, comandos e reservas
```

Consulte `docs/VERIFICACAO.md` para origem dos dados e validação da entrega.
