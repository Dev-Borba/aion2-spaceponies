import type { Availability } from "@/lib/types";

/**
 * Módulos da MABEL no Discord. Só marque "available" o que está em produção no bot.
 * `href` é a tela do dashboard que configura o módulo (sem o ?guild=).
 */
export const discordModules: { id: string; name: string; description: string; status: Availability; href?: string }[] = [
  { id: "aion-alerts", name: "Alertas de AION 2", description: "Avisos agendados de eventos, com canal, cargo, antecedência e mensagem por evento.", status: "available", href: "/dashboard/alerts" },
  { id: "announcements", name: "Anúncios", description: "Mensagens da administração montadas no site, com prévia, menção a um cargo ou @everyone, enviadas na hora ou agendadas.", status: "available", href: "/dashboard/anuncios" },
  { id: "giveaways", name: "Sorteios", description: "Prêmio, canal e prazo escolhidos no site ou pelo /sorteio; inscrição por botão e sorteio na hora marcada.", status: "available", href: "/dashboard/sorteios" },
  { id: "auto-replies", name: "Respostas automáticas", description: "Quando alguém escreve um gatilho, a MABEL responde sozinha.", status: "available", href: "/dashboard/respostas" },
  { id: "welcome", name: "Boas-vindas e cargo automático", description: "Mensagem para quem entra e, se a administração quiser, um cargo na entrada.", status: "available", href: "/dashboard/boas-vindas" },
  { id: "goodbye", name: "Despedidas", description: "Mensagem no canal escolhido quando alguém sai do servidor.", status: "available", href: "/dashboard/despedidas" },
  { id: "role-buttons", name: "Cargos por botões", description: "Mensagens com até cinco botões; cada membro clica e ganha (ou tira) o cargo.", status: "available", href: "/dashboard/cargos" },
  { id: "tickets", name: "Tickets de atendimento", description: "Um botão abre um canal privado com a equipe; fechar guarda o histórico, e a equipe pode reabrir ou apagar.", status: "available", href: "/dashboard/tickets" },
  { id: "moderation", name: "Moderação", description: "Regras automáticas contra convites, links, menções em massa e excesso de mensagens, /advertir e histórico de casos.", status: "available", href: "/dashboard/moderacao" },
  { id: "logs", name: "Logs do servidor", description: "Entradas, saídas, banimentos, castigos, mensagens editadas e apagadas, cargos, canais e voz, cada tipo no canal escolhido.", status: "available", href: "/dashboard/logs" },
  { id: "temp-voice", name: "Salas de voz temporárias", description: "Canal de criar sala, botão Criar sala e /sala; o dono tranca, esconde, renomeia e escolhe quem entra.", status: "available", href: "/dashboard/canais" },
  { id: "legion-weekly", name: "Ranking semanal da legião", description: "Todo domingo às 20h (Brasília), a MABEL posta quem da SpacePonies mais ganhou combat power na semana.", status: "available", href: "/dashboard/ranking" },
  { id: "notices", name: "Avisos para a administração", description: "Quando a MABEL não consegue fazer algo, ela avisa no canal escolhido e guarda o histórico.", status: "available", href: "/dashboard/avisos" },
  { id: "permissions", name: "Permissões do painel", description: "Quais cargos podem entrar no painel e configurar a MABEL.", status: "available", href: "/dashboard/permissoes" },
  { id: "roles", name: "Gerenciamento de cargos", description: "Atribuição em massa e cargos temporários.", status: "planned" },
  { id: "automation", name: "Automação", description: "Regras do tipo “quando X, faça Y” sem programação.", status: "planned" },
  { id: "custom-commands", name: "Comandos personalizados", description: "Comandos com respostas e embeds definidos pela administração do servidor.", status: "planned" },
];
