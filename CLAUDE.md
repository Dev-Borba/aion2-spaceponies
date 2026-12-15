# Instruções para o Claude: SpacePonies / MABEL

Este repositório tem duas partes:
- o **bot do Discord** da SpacePonies, na raiz (`src/`);
- o **portal MABEL** (site de AION 2 e Discord), em `portal/` (Next.js 16, React 19, TypeScript, Tailwind 4).

Os dois conversam pelo mesmo PostgreSQL. As tabelas do portal ficam no schema `portal`, criado em `portal/src/lib/db.ts` (`PORTAL_SCHEMA`).

Responda sempre em **português do Brasil**. A interface do site também é em pt-BR.

## Regras do dono do projeto

- **Dados do jogo:** não invente horários, informações do jogo, nomes de classes, habilidades nem notícias. Deixe claro o que já existe e o que é planejado. Não invente endpoints.
- **Credenciais:** não exponha no site token do Discord, senha do PostgreSQL nem nenhuma credencial. Nunca leia nem mostre os valores do `.env`; fale só os nomes das variáveis.
- **A MABEL:** não mude a aparência dela nem crie outra personagem. Preserve os arquivos originais.
- **Fontes de terceiros:** não coloque no site nome nem link de sites de terceiros usados como fonte. Não copie dados de sites de terceiros cujos termos proíbam. Por exemplo, os termos do questlog.gg proíbem extrair o banco de dados deles e usar robôs, então não use nada de lá, nem os nomes.
- **README:** não escreva README ensinando outras pessoas a baixar e usar o projeto.
- **Mudanças no banco:** em produção, só com o pedido claro do dono.

## Publicar o portal (VPS)

O site é https://mabelspace.com.br e roda em Docker numa VPS da Hostinger (VM `2131432`, IP `187.41.121.97`).
- **Repositório na VPS:** clone em `/opt/aion2-spaceponies`.
- **Pasta de build:** `/opt/mabel-portal`. O `.env` de produção fica lá e não é versionado.

**Computador principal:** o de casa (`DESKTOP-0H61H5G`). Ele entra na VPS com `ssh mabel-vps`: a chave permanente `gabriel-casa` (`~/.ssh/mabel_casa`) fica carregada no `ssh-agent` do Windows e o atalho está em `~/.ssh/config`. Daí, pule os passos 2 e 4 e rode os comandos do passo 3 com `ssh mabel-vps "..."`. O computador do trabalho é secundário, acessado por Remote Control.

Chaves aceitas pela VPS: `gabriel-casa` (casa), `gabriel-trabalho` (trabalho), `gabriel-windows` (antiga, senha esquecida) e `hostinger-vps-linux`. Se o dono sair do trabalho, tire a `gabriel-trabalho`.

Passo a passo:
1. **Commit e push** no GitHub (branch `main`).
2. **Chave SSH temporária** (só de outra máquina ou de uma sessão na nuvem, que não alcança a porta 22): crie com `ssh-keygen -t ed25519 -N "" -C mabel-deploy-temp`. Adicione a pública pelo conector da Hostinger, operação `vps_ssh-keys_add-virtual-machine`, com `{virtualMachineId: 2131432, keys: [chave]}`. Espere uns 8 segundos.
3. **Na VPS:**
   ```
   cd /opt/aion2-spaceponies && git pull --ff-only
   docker tag mabel-portal-web mabel-portal-web:antes-<nome>      # cópia de segurança
   rsync -rci --exclude .env --exclude ".env*.local" --exclude node_modules --exclude .next \
     --exclude "*.tsbuildinfo" --exclude next-env.d.ts /opt/aion2-spaceponies/portal/ /opt/mabel-portal/
   cd /opt/mabel-portal && docker compose build -q && docker compose up -d
   curl http://127.0.0.1:3001/...   # conferir
   ```
   O `rsync` não apaga arquivos. Se um arquivo foi removido do repositório, apague à mão em `/opt/mabel-portal/src`.
4. **Tire a chave:** operação `vps_ssh-keys_remove-virtual-machine`, com os mesmos parâmetros. Confirme que o SSH dá "Permission denied" e apague os arquivos da chave.

Já existem estas imagens de segurança: antes-receitas, antes-colar-receitas, antes-abas-receitas, antes-icones e outras antes delas.

Para rodar algo no banco de produção, use `docker compose exec -T web node script.js`. O script precisa ficar dentro de `/app` para achar o `pg`; apague-o depois com `-u root`. O host da VPS não tem node.

## Receitas (Ferramentas → Receitas, Crafting Calculator, Calculadora de materiais)

- **Origem:** o jogo não publica receitas. Elas vêm de **prints do próprio jogo** (janela Criação) que o dono manda, e o Claude lê.
  - Nos prints, "2/3" quer dizer que tem 2 e a receita pede 3.
  - Nomes cortados com "…" não se completam por palpite: pergunte.
- **Categoria:** é "Profissão / Subcategoria", igual às abas do jogo (lista em `PROFISSOES`, em `portal/src/lib/aion2/fabricacao.ts`):
  - Armaria: Montante, Espada Longa, Adaga, Maça, Guarda-braço, Material
  - Armoraria: Elmo, Espaldeiras, Torso, Pernas, Luvas, Botas, Capa, Material
  - Artesanato: Arco, Cajado, Colar, Brinco, Anel, Bracelete, Material
  - Alquimia: Grimório, Orbe, Poção, Pergaminho, Pedra de Mana, Material
  - Culinária: Comida
- **Formato do "Colar várias"** (uma por linha):
  `Item | Material x3, Outro x2 | rende 1 | taxa 0 | categoria Armaria / Montante | nota texto`
- **Rende e taxa:** o jogo não mostra, então ficam rende 1 e taxa 0.
- **Ícones:**
  - Ficam na tabela `portal.aion2_item_icons`, em webp 64×64, com o nome normalizado como chave.
  - A staff troca clicando no ícone na página Receitas.
  - Se não houver ícone enviado, o site usa o ícone oficial do catálogo `portal.aion2_items`, quando o nome bate.
  - Nas próximas levas, recorte os ícones dos prints: os materiais saem do painel "Material de Criação" e o item sai da arte do centro, sem o selo de COMBO.
- **Já cadastrado:** Armaria / Montante, 5 receitas.
- **Falta:**
  - o ícone do Montante do Lorde Dragão Verdadeiro Brilhante;
  - Pedra de Refino e Od (Vinculado) estão com um selo "?" no ícone;
  - as outras subcategorias.

## Testar o portal localmente

- **Comandos:** `cd portal && npm install && npm run dev` (porta 3000); confira os tipos com `npx tsc --noEmit`.
- **`.env` local:** precisa de um em `portal/` (modelo em `portal/.env.example`). Sem `DATABASE_URL`, receitas e ícones ficam só na memória.
- **Arquivos:** grave com fim de linha LF.
- **Commits:** a mensagem termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Ranking semanal no Discord

- **O que é:** todo domingo às 20h (Brasília), o site posta com o token da MABEL os 5 personagens que mais ganharam combat power em 7 dias. Só entram personagens públicos e conferidos no jogo; o usuário do Discord nunca aparece.
- **Onde:** `portal/src/lib/data/legion-weekly.ts` (cálculo, mensagem e agendador, ligado em `portal/src/instrumentation.ts`); tela em Dashboard → Ranking semanal (`/dashboard/ranking`).
- **Banco:** tabela `portal.legion_weekly`. `last_week` guarda o domingo já postado, para não postar duas vezes.
- **Falhas:** se o site estiver fora do ar, posta quando voltar, até 6 h depois. Erro de permissão ou canal apagado vira aviso em Avisos.

## Ideias oferecidas e ainda não feitas

- **Caverna do Leão:** desligar a configuração antiga de log.
- **Mapa:** está em manutenção. Para reabrir, mude a constante `MAPA_EM_MANUTENCAO` para `false` em `portal/src/content/map.ts` e publique.
