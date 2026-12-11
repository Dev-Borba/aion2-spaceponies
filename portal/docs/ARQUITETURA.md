# MABEL — Arquitetura e decisões

## 1. Análise dos assets

**Vídeo** (`assets-source/mabel-intro.mp4`) — ffprobe:

| Propriedade | Valor |
| --- | --- |
| Codec | H.264 High, yuv420p |
| Resolução / FPS | 1280×720 · 24 fps |
| Duração / frames | 4,0 s · 96 frames |
| Tamanho | 2,1 MB (+ faixa AAC) |
| **Keyframes** | **1 (apenas o frame 0)** |

**Problema:** com um único keyframe, cada `currentTime` para trás obriga o decoder a voltar ao frame 0 e decodificar até o alvo. O scrub fica travado, sobretudo ao rolar para cima e no Safari.

**Solução (originais preservados):**
1. `intro-scrub.mp4` (CRF 16, 4,9 MB) / `intro-scrub-mobile.mp4` (CRF 19, 3,7 MB), ambos em 1280×720 — re-encode all-intra (`-g 1 -bf 0 -an -tune animation -movflags +faststart`): todo frame é keyframe, seek imediato. Usado no mobile e em economia de dados, sincronizado por `currentTime`, com fila de seek.
2. `frames/desktop/*.webp` (96 × 1280w, WebP q90, ~5,9 MB) e `frames/mobile/*.webp` (960w, q86) — sequência desenhada em `<canvas>`. Modo principal no desktop: sem latência de decoder, scrub perfeito nos dois sentidos.
3. Qualidade: o vídeo original já é 720p a 2 Mbps; os derivados usam compressão quase sem perdas visuais, o canvas usa suavização de alta qualidade e o zoom do scroll é contido (4%) para não evidenciar a resolução de origem. As URLs levam versão (`?v=2`) porque `/media` tem cache imutável.
4. Carregamento progressivo em passes (1/16 → 1/8 → … → todos): a animação funciona desde o primeiro frame, desenhando o frame carregado mais próximo. O poster aparece na hora; o resto do portal nunca espera o vídeo.

**Personagem** (1288×1221, fundo cinza claro `#f7f7f7`): recorte por flood-fill a partir das bordas (só o fundo conectado é removido, mais bolsões fechados na metade inferior), borda suavizada e descontaminada. A arte original é exibida sem alterações na página da MABEL.

**Background** (1600×900): exportado em WebP/AVIF e dividido em duas camadas (céu e cristas) para parallax real de profundidade.

## 2. Identidade visual

Paleta extraída dos assets:

| Token | Hex | Origem |
| --- | --- | --- |
| abyss / night / deep | `#04141a` `#082229` `#0c2f38` | céu noturno |
| gold / ember | `#f2b544` `#ffd27a` | luz nas cristas |
| lime | `#a8dd5c` | pelagem |
| mane | `#13894f` | crina |
| antenna | `#f6d42a` | antenas |
| aurora / rune | `#34e3c4` `#c044ee` | cantos do background (uso raro) |

Tipografia: **Cinzel** (fantasia medieval, títulos) · **Manrope** (texto) · **JetBrains Mono** (rótulos HUD, tecnologia). Linguagem visual: molduras com cantos de janela de MMORPG, linhas douradas das cristas, hotbar de habilidades, anéis holográficos — sem glassmorphism ou neon excessivos, listas e tabelas editoriais em vez de grades de cards.

## 3. Navegação

Navbar fixa: Início · MABEL ▾ · AION 2 ▾ · Ferramentas · Notícias · Discord ▾ · SpacePonies, mais idioma (PT/EN), Entrar com Discord / Acessar Dashboard e Adicionar MABEL. Mobile: painel em tela cheia com acordeões. Hub AION 2 tem sub-navegação própria (régua dourada).

## 4. Sequência cinematográfica (uma timeline, pin de 640% no desktop / 460% no mobile, scrub 0,6)

| Unid. | Etapa | O que acontece |
| --- | --- | --- |
| 0–0,5 | 01 Entrada | Vídeo em tela cheia, marca MABEL, indicador de rolagem |
| 0–4 | 02 Vídeo | Frame = progresso do scroll (reversível) + zoom progressivo |
| 3,4–5,8 | 03 MABEL | Máscara circular abre o palco; personagem acende (brilho 0→1), anéis HUD, título por caracteres (SplitText com máscara) |
| 5,8–7,6 | 04 AION 2 | Máscara de baixo para cima revela o mundo; céu e cristas em velocidades diferentes; MABEL encolhe e vira companheira sobre as cristas |
| 7,6–9,6 | 05 Ferramentas | Hotbar estilo MMORPG: cada slot acende conforme o scroll, com "cooldown" cônico |
| 9,6–10 | 06 Portal | Dissolve para o hub funcional, sem animações pesadas |

`prefers-reduced-motion`: versão estática com a mesma narrativa (sem pin/scrub/parallax) e Lenis desligado. Lenis é sincronizado ao ticker do GSAP (um único rAF). `gsap.matchMedia` recria e limpa a timeline por breakpoint.

## 5. Componentes

```
cinematic/  CinematicIntro · useScrubMedia · HudRings · Starfield · StageProgress
aion2/      EventTracker · WorldBossTracker · DatabaseExplorer · InteractiveMap (dinâmico) · ActivityJournal · Aion2Nav
mabel/      DiscordEmbedDemo
discord/    CommandsExplorer
dashboard/  Sidebar · AlertSettingsForm · GuildPicker · DashboardHeading
ui/         Section/PageHeader · Reveal/Parallax · StatusBadge/DemoNotice · ServiceStatusList · NewsList
providers/  SmoothScroll (Lenis+GSAP) · LocaleProvider
```

## 6. Dependências externas

| Funcionalidade | Depende de | Situação |
| --- | --- | --- |
| Agenda de eventos (SA) | Banco do bot: `shugo_schedule_cache` | Implementado; demais eventos e região Global usam a agenda do portal |
| Status do bot | Banco do bot: idade da última sincronização da agenda | Implementado |
| Login / servidores | Discord OAuth2 (`/users/@me`, `/users/@me/guilds`) | Implementado |
| Canais/cargos | Discord Bot API (`/guilds/{id}/channels`, `/roles`) | Implementado, opcional |
| Alertas | Banco do bot: `shugo_alert_settings` + `audit` | Implementado; o bot usa na hora |
| Classes, itens, mapas, bosses, notícias | Fontes oficiais/autorizadas | Estrutura pronta, dados demonstrativos |

A integração com o bot é feita pelo banco compartilhado (ver "Integração com o bot"), sem endpoints presumidos.

## Segurança

- Tokens (OAuth, bot, banco) apenas no servidor; nada com `NEXT_PUBLIC_` é segredo.
- Sessão em cookie httpOnly criptografado (JWE A256GCM), `SameSite=Lax`, `Secure` em produção.
- OAuth com `state` aleatório em cookie de 10 min.
- Escrita na API exige mesma origem (`Origin`), sessão válida e permissão Gerenciar Servidor verificada no Discord a cada requisição.
- Validação zod em todas as entradas; IDs do Discord validados por regex.
- Cabeçalhos de segurança (nosniff, frame-options, referrer, permissions-policy).

## Agenda de eventos (timers)

- Fonte atual: regras compiladas pela comunidade no Atreia Lens (https://atreialens.com/timers), revisadas em 10/12/2026. Não existe tabela oficial completa da NCSOFT; todas as telas mostram a fonte e o aviso "vale o horário do jogo".
- As regras ficam em `src/content/events.ts`, uma por evento e servidor (`SA` = UTC-3, `GLOBAL` = UTC+9). Eventos presos ao relógio UTC usam `timeZone: "UTC"`; os presos ao relógio do servidor usam o fuso do servidor.
- `src/lib/data/events.ts`: com o banco do bot configurado, os eventos SA que o bot conhece usam os horários dele; se o banco falhar, volta para a agenda do portal.
- O servidor escolhido fica em `localStorage` (`mabel_region`); sem escolha, fusos brasileiros abrem em SA e os demais em Global.
- Ao revisar os horários (patch novo), atualize `SCHEDULE_REVIEWED_AT`.

## Notícias oficiais

- Fonte: a API pública (não documentada) que o site oficial usa para montar as listas `board/notice` e `board/update` em `api-global-community.plaync.com/aion2_global/board/{notice_en|update_en}/article/search/moreArticle`.
- `src/lib/data/official-news.ts` busca no servidor com cache de 30 min, valida com zod e guarda só título, data, resumo curto da NC e link. Os avisos diários "Account Restrictions" ficam de fora.
- Se a NC mudar ou derrubar a API, a lista oficial fica vazia e a página avisa; o resto do portal segue normal.
- `/api/news` expõe as notícias normalizadas para o bot da MABEL.

## Personagens dos membros e ranking da legião

Os dados de personagem são **informados pelos próprios membros** — o portal não coleta dados do site da NC (os Termos de Uso da NC proíbem acesso automatizado e scraping sem autorização).

- **Cadastro:** `/dashboard/personagens` (login Discord). Até 8 personagens por membro; nome, região, servidor, facção, classe, nível, combat power, "principal" e "mostrar no ranking".
- **Ranking público:** `/spaceponies/legiao` — composição por classe, filtros e ranking de CP com variação em 7 dias. Nunca expõe o usuário do Discord.
- **API:** `GET/POST /api/me/characters`, `PUT/DELETE /api/me/characters/{id}` (sessão + mesma origem), `GET /api/legion` (público).
- **Quem pode cadastrar:** com `SPACEPONIES_GUILD_ID` definido, só membros desse servidor Discord (verificado pelo escopo `guilds`). Em produção, sem essa variável o cadastro fica desativado (503).
- **Unicidade:** região + servidor + nome é único (sem diferenciar maiúsculas). Se alguém cadastrar o personagem de outra pessoa, a staff resolve manualmente.
- **Histórico:** cada mudança de CP ou nível grava uma linha em `portal.character_snapshots`.
- **Banco:** `db/migrations/002_characters.sql`. O Postgres do Docker só roda as migrações num volume novo; num banco existente aplique com `psql "$DATABASE_URL" -f db/migrations/002_characters.sql`. Usa o mesmo `SETTINGS_DRIVER=postgres`; com `memory` os dados somem ao reiniciar.

## Integração com o bot (banco compartilhado)

Portal e bot (`aion2-spaceponies`) rodam na mesma VPS (Hostinger) e usam o **mesmo PostgreSQL** — o container `db` do compose do bot. O portal entra na rede Docker do bot (`BOT_NETWORK`); o banco segue sem porta exposta.

| O quê | Tabela (bot) | Portal |
| --- | --- | --- |
| Horários SA | `shugo_schedule_cache` (região `global-sa`, sincronizada pelo bot a cada 30 min) | Lê. Dias do bot 1=seg…7=dom viram 0=dom…6=sáb |
| Alertas | `shugo_alert_settings` (guild + evento: ativo, canal, cargo, antecedência 0–120) | Lê e grava |
| Auditoria | `audit` | Toda gravação/remoção registra `shugo.alert.configure` / `shugo.alert.delete` com `via: "portal"` |
| Personagens | — | Schema próprio `portal`, criado sozinho (`src/lib/db.ts`) |

- Contrato espelhado em `src/lib/data/bot.ts` (IDs de `src/config/shugo.js` do bot). Se o bot mudar os eventos ou as tabelas, atualize esse arquivo.
- O bot atende um único servidor: `SPACEPONIES_GUILD_ID` do portal = `DISCORD_GUILD_ID` do bot. Os alertas só aceitam esse servidor e exigem Gerenciar Servidor.
- Configurações gerais (região SA, horário de São Paulo) são fixas no bot e aparecem só como informação.
- Cookies do portal: `mabel_portal_session` e `mabel_portal_oauth` — diferentes dos do painel do bot (`mabel_session`, `mabel_login`).
- Portas: painel do bot `127.0.0.1:3000`, portal `127.0.0.1:3001`.
- Os outros módulos do bot (moderação, tickets, sorteios, boas-vindas…) continuam no painel web do bot por enquanto.
