# 🪐 MABEL — SpacePonies

A **MABEL** é a companheira da Legião **SpacePonies** em AION 2 (região América do Sul).
Este repositório reúne as duas partes do projeto:

| Parte | Pasta | O que faz | Endereço |
| --- | --- | --- | --- |
| **Bot do Discord** | raiz (`src/`) | Alertas de eventos, painéis, PTs, sorteios, moderação, boas-vindas, tickets | — |
| **Painel do bot** | raiz (`src/web/`) | Administração do servidor pelo navegador | https://painel.mabelspace.com.br |
| **Portal** | [`portal/`](portal/) | Site público com introdução animada, hub de AION 2, ranking da legião e dashboard de alertas | https://mabelspace.com.br |

Os três usam o **mesmo banco PostgreSQL**. O bot sincroniza a agenda de eventos e dispara os alertas; o portal lê essa agenda e grava as configurações de alerta nas mesmas tabelas.

```text
                 ┌──────────────┐
  Discord  ◄─────┤     bot      │──┐
                 └──────────────┘  │
                 ┌──────────────┐  │   ┌──────────────┐
  painel.…  ◄────┤  web (3000)  │──┼──►│  PostgreSQL  │
                 └──────────────┘  │   └──────────────┘
                 ┌──────────────┐  │
  mabelspace ◄───┤ portal (3001)│──┘
                 └──────────────┘
         (Caddy na frente cuida do HTTPS)
```

---

## Bot do Discord

Node.js 24 · discord.js 14 · PostgreSQL 17 · Luxon · Docker

### Comandos

| Comando | Quem usa | O que faz |
| --- | --- | --- |
| `/agenda` | todos | Próximos eventos de SA |
| `/status` | todos | Situação dos alertas e cronogramas |
| `/shugo` | administração | Painel e alertas dos eventos do Shugo |
| `/pt criar` | todos | Monta grupos para dungeons (tank, healer, DPS) |
| `/pt configurar` | administração | Define os cargos de cada função |
| `/sorteio` | administração | Editor privado de sorteios |
| `/painel` | administração | Publica o painel SpacePonies no canal |
| `/alertas` | administração | Canal, antecedência (0–120 min), cargo e ativação |
| `/evento` | administração | Cronogramas próprios: cadastrar, verificar, pausar, listar |
| `/advertir`, `/casos` | moderação | Advertências e histórico de casos |

Comandos de administração exigem **Gerenciar Servidor**; os de moderação, **Moderar Membros**. O bot atende só o servidor definido em `DISCORD_GUILD_ID`.

### Módulos

```text
src/modules/aion2/shugo/     agenda do Shugo, painel e alertas (sincroniza a cada 30 min)
src/modules/aion2/events/    cronogramas próprios e entrega de alertas
src/modules/aion2/parties/   PTs para dungeons
src/modules/discord/         anúncios, auto-respostas, logs de eventos, saída, moderação,
                             painéis de cargos, sorteios, tickets, boas-vindas, auditoria
src/web/                     painel web (login Discord, administração, Central AION 2)
src/db/                      conexão, schema e auditoria
src/commands/                definições e handlers dos comandos
test/                        testes (node --test)
```

### Variáveis de ambiente (`.env` na raiz)

| Variável | Para quê |
| --- | --- |
| `DISCORD_TOKEN` | Token do bot |
| `DISCORD_CLIENT_ID` | ID da aplicação |
| `DISCORD_CLIENT_SECRET` | Login no painel web |
| `DISCORD_GUILD_ID` | ID do servidor SpacePonies |
| `POSTGRES_PASSWORD` | Senha do banco (use só letras e números, por exemplo hexadecimal longo) |
| `WEB_BASE_URL` | Endereço público do painel, ex.: `https://painel.mabelspace.com.br` |
| `DATABASE_URL` | Só para rodar fora do Docker |

Nunca faça commit do `.env`.

### Rodar com Docker

```bash
docker compose up -d --build
docker compose exec bot node src/deploy.js   # registra os comandos no servidor
docker compose logs -f bot
```

O banco fica num volume persistente e sem porta exposta. **Não use `docker compose down -v`**: isso apaga os dados.

### Desenvolvimento local

Requer Node.js ≥ 24.17 e um PostgreSQL acessível (ajuste `DATABASE_URL` no `.env`).

```bash
npm ci
npm test
npm run deploy     # registra os comandos
npm start          # bot
npm run start:web  # painel web
```

O schema é aplicado sozinho na inicialização. Detalhes da entrega de alertas em [`docs/VERIFICACAO.md`](docs/VERIFICACAO.md).

---

## Portal

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · GSAP + ScrollTrigger · Lenis

Tudo sobre o portal está em [`portal/README.md`](portal/README.md). Resumo:

```bash
cd portal
npm install
npm run dev        # http://localhost:3000 (sem .env usa dados de exemplo)
```

Em produção ele entra na rede Docker do bot e usa o mesmo banco. Suas tabelas ficam no schema `portal` e são criadas sozinhas.

---

## Produção (VPS)

Ubuntu 24.04 com Docker. Tudo fica em `/opt`:

| Pasta na VPS | Conteúdo |
| --- | --- |
| `/opt/aion2-spaceponies` | bot + painel + banco (este repositório) |
| `/opt/mabel-portal` | portal (conteúdo da pasta `portal/`) |
| `/opt/mabel-proxy/Caddyfile` | Caddy: HTTPS automático e encaminhamento dos domínios |

```text
mabelspace.com.br         → 127.0.0.1:3001  (portal)
www.mabelspace.com.br     → redireciona para mabelspace.com.br
painel.mabelspace.com.br  → 127.0.0.1:3000  (painel do bot)
```

**Atualizar o bot:**

```bash
cd /opt/aion2-spaceponies && git pull && docker compose up -d --build
```

**Atualizar o portal** (sobe primeiro o bot, que cria o banco e a rede):

```bash
cd /opt/mabel-portal && docker compose up -d --build
```

O `.env` do portal na VPS é montado a partir do `.env` do bot (mesmo token, mesma aplicação do Discord, senha do banco).

### Discord OAuth2

Na aplicação do bot, em **OAuth2 → Redirects**, ficam os dois endereços:

```text
https://mabelspace.com.br/api/auth/discord/callback        (portal)
https://painel.mabelspace.com.br/auth/discord/callback     (painel do bot)
```

---

## Segurança

- Tokens, senhas e segredos só no `.env` (fora do Git) e nunca no navegador.
- O banco não tem porta aberta para a internet.
- Containers rodam sem privilégios extras (`no-new-privileges`) e, no bot, com sistema de arquivos só de leitura.
- Toda mudança de configuração feita pelo painel ou pelo portal fica registrada na tabela `audit`.
- Faça backup do volume do PostgreSQL.
