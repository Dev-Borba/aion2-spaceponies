import type { Availability } from "@/lib/types";

/** Revise os status com a equipe do bot — apenas alertas de AION 2 constam como existentes. */
export const discordModules: { id: string; name: string; description: string; status: Availability }[] = [
  { id: "aion-alerts", name: "Alertas de AION 2", description: "Avisos agendados de eventos, com canal, cargo e antecedência por servidor.", status: "available" },
  { id: "moderation", name: "Moderação", description: "Castigos, banimentos, filtros e histórico de infrações.", status: "planned" },
  { id: "tickets", name: "Sistema de tickets", description: "Atendimento privado com categorias, transcrição e fechamento automático.", status: "planned" },
  { id: "autorole", name: "Autorole", description: "Cargos automáticos na entrada e por reação/botão.", status: "planned" },
  { id: "roles", name: "Gerenciamento de cargos", description: "Atribuição em massa, cargos temporários e hierarquia.", status: "planned" },
  { id: "welcome", name: "Boas-vindas", description: "Mensagens e embeds personalizados para novos membros.", status: "planned" },
  { id: "logs", name: "Logs administrativos", description: "Registro de mensagens apagadas, entradas, saídas e ações da staff.", status: "planned" },
  { id: "channels", name: "Gerenciamento de canais", description: "Criação de canais temporários, permissões e organização.", status: "planned" },
  { id: "automation", name: "Automação", description: "Regras do tipo “quando X, faça Y” sem programação.", status: "planned" },
  { id: "custom-commands", name: "Comandos personalizados", description: "Respostas e embeds definidos pela administração do servidor.", status: "planned" },
  { id: "permissions", name: "Permissões", description: "Quem pode usar cada comando e configurar a MABEL.", status: "planned" },
];
