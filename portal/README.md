# MABEL — Portal

Site público da **MABEL** em https://mabelspace.com.br: introdução cinematográfica, hub de AION 2, ranking da legião SpacePonies e dashboard com login pelo Discord.

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · GSAP 3 + ScrollTrigger · Lenis · Lucide · zod · PostgreSQL · Docker

> Esta pasta faz parte do repositório do bot. Visão geral, VPS e domínios: [README principal](../README.md).

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # opcional
npm run dev                   # http://localhost:3000
```

Sem `.env.local` o portal funciona com dados de exemplo, guarda tudo em memória e o login mostra um aviso de configuração. Para desenvolver sem banco, use `SETTINGS_DRIVER=memory`.

## Variáveis de ambiente

Modelo completo em [`.env.example`](.env.example).

| Variável | Para quê |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Endereço público (entra no build e no redirect do Discord) |
| `NEXT_PUBLIC_MABEL_INVITE_URL`, `NEXT_PUBLIC_SPACEPONIES_DISCORD_URL` | Botões de convite (opcionais) |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Login com Discord (pode ser a mesma aplicação do bot) |
| `DISCORD_BOT_TOKEN` | Lista canais e cargos no dashboard; usado só no servidor |
| `SESSION_SECRET` | Criptografa o cookie de sessão (32+ caracteres) |
| `SPACEPONIES_GUILD_ID` | Servidor SpacePonies: limita o dashboard e o cadastro de personagens aos membros |
| `SETTINGS_DRIVER` | `postgres` em produção, `memory` em desenvolvimento |
| `DATABASE_URL` | Banco do bot, ex.: `postgresql://spaceponies:SENHA@db:5432/spaceponies` |
| `BOT_NETWORK` | Rede Docker do bot (padrão `aion2-spaceponies_default`) |

As variáveis `NEXT_PUBLIC_*` entram no build: depois de mudá-las, reconstrua a imagem.

## Integração com o bot

O portal usa o **mesmo PostgreSQL** do bot:

- **Agenda** (`/aion2/events`): lê `shugo_schedule_cache`, a mesma agenda que dispara os alertas no Discord. Se o banco não responder, mostra a agenda de referência da comunidade.
- **Alertas** (`/dashboard/alerts`): lê e grava `shugo_alert_settings`, com registro em `audit` (`via: "portal"`). O bot passa a usar a mudança no próximo ciclo.
- **Status** (`/dashboard/status`): o bot é considerado no ar se a agenda foi sincronizada nos últimos 45 minutos.
- **Personagens e ranking** (`/dashboard/personagens`, `/spaceponies/legiao`): tabelas próprias no schema `portal`, criadas sozinhas na primeira consulta. A página pública não mostra dados do Discord.

## Produção

```bash
# o bot sobe primeiro (cria o banco e a rede Docker)
docker compose up -d --build   # nesta pasta, com .env preenchido
```

- O container publica `127.0.0.1:3001`. O Caddy da VPS encaminha `mabelspace.com.br` para essa porta.
- O banco continua sem porta aberta: o portal entra na rede Docker do bot.
- Redirect no Discord: `https://mabelspace.com.br/api/auth/discord/callback`.

## Assets

Os originais ficam intactos em `assets-source/`. As versões otimizadas em `public/media/` são geradas com:

```bash
FFMPEG_PATH=/usr/bin/ffmpeg npm run assets
```

Os emblemas das classes em `public/media/classes/` são os oficiais do jogo. Diagnóstico do vídeo em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## O que é real e o que é exemplo

| Área | Situação |
| --- | --- |
| Introdução cinematográfica, navegação, PT/EN da interface | Pronto |
| Login Discord, dashboard de alertas, status | Pronto, ligado ao banco do bot |
| Agenda de eventos | Dados reais do bot (com reserva da comunidade) |
| Cadastro de personagens e ranking da legião | Pronto; os membros cadastram os próprios personagens |
| Classes | Emblemas oficiais; textos descritivos da equipe |
| Personagens de todo o jogo, database de itens, mapa | Aguardando autorização de dados ([pedido](docs/pedido-autorizacao-nc.md)) |

Telas com dados de exemplo trazem esse aviso na própria página.

## Estrutura

```text
src/
  app/(site)/        páginas públicas
  app/(dashboard)/   dashboard (login obrigatório)
  app/api/           auth, dashboard, events, health, legion, me/characters, news
  components/        cinematic · aion2 · mabel · discord · dashboard · ui · layout
  content/           textos e dados editáveis
  lib/               db, auth, data (bot, events, characters, status), env
db/migrations/       SQL de referência (o schema é criado pelo código)
scripts/             pipeline de assets (FFmpeg + sharp)
docs/                arquitetura e pedidos de acesso a dados
```
