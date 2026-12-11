import type { Availability } from "@/lib/types";

/**
 * Funcionalidades da MABEL.
 * IMPORTANTE: revise o campo `status` com a equipe do bot. Só marque "available"
 * o que de fato está em produção. Por padrão, apenas o sistema de agendamento de
 * alertas (já existente na MABEL) está como disponível.
 */
export interface Feature {
  id: string;
  icon: "bell" | "swords" | "calendar" | "shield" | "layout" | "ticket" | "users" | "scroll" | "sparkles" | "map";
  title: string;
  short: string;
  description: string;
  status: Availability;
  href: string;
}

export const features: Feature[] = [
  {
    id: "alerts",
    icon: "bell",
    title: "Alertas de eventos",
    short: "Agendamento no Discord",
    description:
      "A MABEL avisa o seu servidor antes dos eventos de AION 2 começarem, usando o sistema de agendamento já existente no bot. Canal, cargo e antecedência configuráveis.",
    status: "available",
    href: "/aion2/events",
  },
  {
    id: "tracker",
    icon: "calendar",
    title: "Event Tracker",
    short: "Contagens regressivas",
    description:
      "Painel web com eventos ativos e próximos, filtros por categoria, servidores América do Sul e Global, relógio do servidor e fuso horário ajustável. Os horários são revisados pela equipe da MABEL a cada atualização do jogo.",
    status: "beta",
    href: "/aion2/events",
  },
  {
    id: "bosses",
    icon: "swords",
    title: "World Bosses",
    short: "Surgimentos e avisos",
    description:
      "Acompanhamento de World Bosses com localização, status, recompensas e notificações por servidor. Estrutura pronta, aguardando dados oficiais.",
    status: "planned",
    href: "/aion2/world-bosses",
  },
  {
    id: "dashboard",
    icon: "layout",
    title: "Dashboard",
    short: "Configuração pelo navegador",
    description:
      "Login com Discord, lista dos servidores que você administra e configuração de alertas de AION 2 sem digitar comandos.",
    status: "beta",
    href: "/dashboard",
  },
  {
    id: "community",
    icon: "shield",
    title: "Gestão de comunidade",
    short: "Moderação, tickets, cargos",
    description:
      "Módulos de moderação, tickets, autorole, boas-vindas e logs administrativos para comunidades de MMORPG.",
    status: "planned",
    href: "/discord",
  },
];

export const availabilityLabel: Record<Availability, string> = {
  available: "Disponível",
  beta: "Beta",
  planned: "Planejado",
  demo: "Dados demonstrativos",
  "awaiting-data": "Aguardando dados oficiais",
};
