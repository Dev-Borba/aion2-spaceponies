/** Status de disponibilidade — usado em todo o portal para nunca apresentar algo planejado como existente. */
export type Availability = "available" | "beta" | "planned" | "demo" | "awaiting-data";

export type EventCategory = "world-boss" | "shugo" | "invasion" | "rift" | "abyss" | "pvp" | "daily" | "weekly" | "special";

/** De onde vem a agenda exibida: API da MABEL ou horários compilados pela comunidade. */
export type EventsSource = "mabel-bot" | "community";

/**
 * Regra de recorrência. Horários em "HH:mm" no fuso `timeZone` do evento.
 * daily  → todos os dias nos horários listados
 * weekly → nos dias da semana (0=domingo) e horários listados
 * once   → data/hora ISO única
 */
export type ScheduleRule =
  | { kind: "daily"; times: string[] }
  | { kind: "weekly"; days: number[]; times: string[] }
  | { kind: "once"; startsAt: string };

export interface GameEvent {
  id: string;
  name: string;
  category: EventCategory;
  region: string;
  timeZone: string;
  durationMinutes: number;
  schedule: ScheduleRule;
  location?: string;
  notes?: string;
  /** true = dado demonstrativo, NÃO é horário do jogo */
  demo: boolean;
  source?: { label: string; url?: string };
}

export interface EventOccurrence {
  event: GameEvent;
  start: Date;
  end: Date;
  active: boolean;
}

export interface WorldBoss {
  slug: string;
  name: string;
  image?: string;
  /** null = ainda não catalogado (não inventamos locais) */
  location: string | null;
  /** Chave do evento na agenda; o id final é "<servidor>-<eventKey>", ex.: "sa-kaira". */
  eventKey: string;
  /** vazio = ainda não catalogado */
  rewards: string[];
  source?: { label: string; url?: string };
  info?: string;
  demo: boolean;
}

export type ClassArchetype = "defesa" | "corpo-a-corpo" | "furtivo" | "distancia" | "magia" | "suporte" | "cura";

/**
 * Classe jogável. Só guardamos o que vem de fonte verificável: nome oficial, a descrição do site
 * oficial (resumida em pt-BR) e links para quem já mantém builds e rankings. Habilidades,
 * equipamentos e builds próprios entram quando houver uma fonte de dados confiável.
 */
export interface Aion2Class {
  slug: string;
  /** nome oficial, como aparece no jogo e no site da NC */
  name: string;
  archetype: ClassArchetype;
  /** função resumida, ex.: "Defesa" */
  role: string;
  /** resumo em pt-BR da descrição oficial */
  summary: string;
  /** traços citados na descrição oficial */
  traits: string[];
  /** cor do brasão da classe (tokens do tema) */
  accent: string;
  demo: boolean;
}

export type DbCategory =
  | "equipamentos" | "armas" | "armaduras" | "acessorios" | "materiais" | "consumiveis"
  | "npcs" | "monstros" | "bosses" | "missoes" | "habilidades" | "crafting";

export interface DbEntry {
  slug: string;
  name: string;
  category: DbCategory;
  rarity?: "comum" | "incomum" | "raro" | "heroico" | "lendario" | "mitico";
  level?: number;
  tags: string[];
  description: string;
  attributes?: Record<string, string | number>;
  demo: boolean;
  source?: { label: string; url?: string };
}

export type NewsKind = "oficial" | "atualizacao" | "patch" | "manutencao" | "evento" | "conteudo" | "balanceamento" | "portal";

export interface NewsItem {
  slug: string;
  title: string;
  kind: NewsKind;
  publishedAt: string;
  summary: string;
  body: string[];
  source: { label: string; url?: string };
  /** notícia de outro site: o portal mostra só título/resumo e manda o leitor para lá */
  externalUrl?: string;
  /** idioma do texto original, quando não for pt-BR */
  language?: "en";
  /** exemplo de layout — nunca apresentado como notícia real */
  demo: boolean;
}

export interface Guide {
  slug: string;
  title: string;
  category: "Portal" | "Discord" | "PvE" | "PvP" | "Iniciante";
  summary: string;
  updatedAt: string;
  sections: { heading: string; body: string[] }[];
  demo: boolean;
}

export interface BotCommand {
  name: string;
  description: string;
  module: string;
  usage: string;
  examples: string[];
  permissions?: string;
  status: Availability;
}
