<div align="center">

<a href="https://mabelspace.com.br">
  <img src="docs/media/mabel-intro.webp" alt="MABEL, a pônei alienígena verde da Legião SpacePonies, olhando o céu estrelado" width="800">
</a>

# MABEL

**A companheira da Legião SpacePonies em AION 2**

[mabelspace.com.br](https://mabelspace.com.br)

</div>

---

## Quem é a MABEL

A MABEL é uma pônei alienígena que vive no Discord da **SpacePonies**, legião de AION 2 na região **América do Sul**.
Ela avisa a legião antes dos eventos, ajuda a montar grupos para dungeons e cuida dos sorteios, tudo em português.

Ela foi feita só para a SpacePonies e não é um bot público para outros servidores.

---

## O que ela já faz

### AION 2

- **Alertas do Shugo**: acompanha a agenda dos eventos e avisa no canal escolhido, com a antecedência e o cargo que a administração definir. Cada evento pode ter a sua própria mensagem.
- **Agenda**: mostra os próximos eventos de SA a qualquer membro.
- **Eventos próprios**: a administração cadastra world bosses, Abismo e outros horários. Eles só passam a gerar alertas depois que alguém confere e confirma os horários no jogo.
- **PTs para dungeons**: monta grupos com vagas de tank, healer e DPS, e cada membro entra pelos botões da mensagem.

### Comunidade

- **Sorteios**: editor completo no Discord e no site, que valida os participantes e mostra quantos estão concorrendo.
- **Respostas automáticas** para as perguntas que mais aparecem, criadas e testadas pelo site.
- **Boas-vindas, despedidas e cargo automático**: quem entra recebe uma mensagem no canal escolhido e, se a administração quiser, um cargo; quem sai ganha uma despedida.
- **Cargos por botões**: mensagens com até cinco botões; cada membro clica e ganha o cargo (ou tira, se a administração deixar). Dá para limitar a um cargo só por painel.
- **Tickets de atendimento**: o membro clica no botão do painel e a MABEL abre um canal privado com ele e a equipe. Fechar tira o acesso de quem abriu e guarda o histórico; a equipe pode reabrir ou apagar o canal.
- **Registros do servidor (logs)**: entradas, saídas, banimentos, expulsões, castigos, mensagens editadas e apagadas, cargos, canais, voz, emojis e mudanças no servidor, cada tipo no canal que a administração escolher.
- **Moderação automática**: regras contra convites, links externos, menções em massa e excesso de mensagens, que apagam, advertem ou aplicam castigo temporário. A equipe nunca é afetada, e cada advertência ou castigo vira um caso no histórico.
- **Salas de voz temporárias**: quem entra no canal de criar sala, clica em **Criar sala** no painel ou usa `/sala criar` ganha uma sala de voz própria, que a MABEL apaga quando fica vazia. O dono controla a sala pelos botões ou pelo `/sala` (trancar, esconder, nome, limite, permitir, bloquear, passar ou pegar a sala). A administração monta as salas pelo site ou pelo `/configurar`, em três tipos: **padrão**, **clonar** (a sala copia o canal de criar) e **dinâmico** (sempre fica uma sala vazia na categoria; quem entra vira dono). O nome das salas aceita `{nome}`, `{seq}`, `{animal}` e `{cor}`.
- **Anúncios**: a administração escreve o anúncio no site, vê a prévia, escolhe o canal e se menciona um cargo ou @everyone, e manda na hora ou agenda para um dia e hora. Dá para editar depois de publicado, tirar do Discord ou duplicar.
- **Avisos para a administração**: quando a MABEL não consegue fazer algo (falta de permissão, canal apagado que estava em uso, mensagem ou alerta que não foi enviado), ela avisa no canal escolhido e guarda o histórico no site.
- **Painel da SpacePonies**: uma mensagem fixa no canal com atalhos para a agenda e o status dos alertas.

## Em construção

- configuração de tudo pelo site.

---

## Comandos

| Comando | Quem usa | O que faz |
| --- | --- | --- |
| `/agenda` | todos | Próximos eventos de SA |
| `/status` | todos | Situação dos alertas |
| `/pt criar` | todos | Abre um grupo para dungeon |
| `/shugo` | administração | Painel e alertas dos eventos do Shugo |
| `/alertas` | administração | Canal, antecedência, cargo e ativação dos alertas |
| `/evento` | administração | Eventos próprios da legião |
| `/painel` | administração | Publica o painel da SpacePonies |
| `/pt configurar` | administração | Cargos de tank, healer e DPS |
| `/sorteio` | administração | Cria e edita sorteios |
| `/advertir` | moderação | Registra uma advertência para um membro |
| `/casos` | moderação | Lista, consulta e revoga casos de moderação |
| `/personagem` | todos | Mostra o personagem do AION 2 num cartão: classe, nível, poder de combate e equipamentos. Busca Elyos e Asmodianos de todos os servidores, ou só um lado |
| `/sala` | todos | Cria a sua sala de voz e controla quem entra, o nome e o limite |
| `/configurar` | Gerenciar servidor | Monta as salas de voz: padrao, clonar, dinamico, predefinido, sequencia, config, listar e remover |

---

## Site

Em **[mabelspace.com.br](https://mabelspace.com.br)** fica a casa da MABEL na internet: uma abertura animada, o hub de AION 2 com a mesma agenda que dispara os alertas no Discord, o ranking da legião e o cadastro de personagens dos membros.

A administração entra com a conta do Discord e configura os alertas de eventos (inclusive a mensagem de cada um) cria sorteios e cuida das respostas automáticas e das boas-vindas e despedidas pelo próprio site. Toda mudança fica registrada, com quem fez e quando.

---

<div align="center">

Feita com Node.js · discord.js · PostgreSQL · Next.js · React · GSAP

**SpacePonies** · AION 2 · América do Sul

</div>
