import type { EventCategory, GameEvent } from "@/lib/types";

/**
 * Agenda de AION 2 — horários não oficiais mantidos pelo portal (o visitante vê só o aviso de
 * "não oficial"; a referência abaixo é para quem mantém o código).
 *
 * A NCSOFT não publica uma tabela oficial com todos esses horários. As regras abaixo seguem o
 * Atreia Lens (https://atreialens.com/timers), que as compila a partir das notas de atualização
 * do Global e da comunidade. Conferido em 10/12/2026. Se o jogo mostrar outro horário, vale o do jogo.
 *
 * Como as regras são escritas:
 *  • Eventos presos ao relógio UTC (iguais em todos os servidores) usam timeZone "UTC".
 *  • Eventos presos ao relógio do servidor usam o fuso do servidor
 *    (Global = UTC+9 → Asia/Seoul; América do Sul = UTC-3 → America/Sao_Paulo).
 *
 * Quando a API da MABEL publicar a agenda, src/lib/data/events.ts passa a usá-la e este arquivo
 * vira apenas o plano B.
 */

export const SCHEDULE_REVIEWED_AT = "2026-12-10";

export const scheduleSource = { label: "Agenda da MABEL" } as const;

/** Ordem de exibição — também usada pelos alertas do dashboard. */
export const categoryOrder = ["world-boss", "shugo", "invasion", "rift", "abyss", "pvp", "daily", "weekly", "special"] as const satisfies readonly EventCategory[];

export const categoryLabel: Record<EventCategory, string> = {
  "world-boss": "Boss de campo",
  shugo: "Festival Shugo",
  invasion: "Invasão",
  rift: "Fenda",
  abyss: "Abismo",
  pvp: "PvP",
  daily: "Reset diário",
  weekly: "Reset semanal",
  special: "Especial",
};

export type RegionId = "SA" | "GLOBAL";

export const regions = [
  { id: "SA", label: "América do Sul (UTC-3)", short: "SA", serverTimeZone: "America/Sao_Paulo", enabled: true },
  { id: "GLOBAL", label: "Global — NA / EU / JP (UTC+9)", short: "Global", serverTimeZone: "Asia/Seoul", enabled: true },
] as const satisfies readonly { id: RegionId; label: string; short: string; serverTimeZone: string; enabled: boolean }[];

const hours = (from: number, step: number, count = 24 / step) =>
  Array.from({ length: count }, (_, i) => `${String((from + i * step) % 24).padStart(2, "0")}:00`);
const halfHours = hours(0, 1).map((t) => t.replace(":00", ":30"));

function eventsFor(region: (typeof regions)[number]): GameEvent[] {
  const server = region.serverTimeZone;
  const base = { region: region.id, demo: false, source: scheduleSource } as const;
  const id = (key: string) => `${region.id.toLowerCase()}-${key}`;
  return [
    {
      ...base,
      id: id("shugo"),
      name: "Festival Shugo",
      category: "shugo",
      timeZone: "UTC",
      durationMinutes: 10,
      schedule: { kind: "daily", times: hours(0, 1) },
      notes: "Toda hora cheia, cerca de 10 minutos.",
    },
    {
      ...base,
      id: id("invasion"),
      name: "Invasão Dimensional",
      category: "invasion",
      timeZone: "UTC",
      durationMinutes: 10,
      schedule: { kind: "daily", times: halfHours },
      notes: "Toda hora aos :30, cerca de 10 minutos.",
    },
    {
      ...base,
      id: id("kaira"),
      name: "Vigilante Kaira",
      category: "world-boss",
      timeZone: "UTC",
      durationMinutes: 30,
      schedule: { kind: "daily", times: hours(1, 3) },
      notes: "Boss de campo a cada 3 horas, a partir de 01:00 UTC.",
    },
    {
      ...base,
      id: id("rift"),
      name: "Fenda do Espaço-Tempo",
      category: "rift",
      timeZone: server,
      durationMinutes: 10,
      schedule: { kind: "daily", times: hours(2, 3) },
      notes: "8 vezes por dia, a cada 3 horas a partir das 02:00 do servidor. A entrada fica aberta por pouco tempo.",
    },
    {
      ...base,
      id: id("battlefield-1"),
      name: "Campo de Batalha",
      category: "pvp",
      timeZone: "UTC",
      durationMinutes: 180,
      schedule: { kind: "daily", times: ["02:00"] },
      notes: "PvP diário — primeiro bloco (3 horas).",
    },
    {
      ...base,
      id: id("battlefield-2"),
      name: "Campo de Batalha",
      category: "pvp",
      timeZone: "UTC",
      durationMinutes: 120,
      schedule: { kind: "daily", times: ["10:00"] },
      notes: "PvP diário — segundo bloco (2 horas).",
    },
    {
      ...base,
      id: id("siege"),
      name: "Cerco do Artefato",
      category: "abyss",
      timeZone: server,
      durationMinutes: 30,
      schedule: { kind: "weekly", days: [4, 6], times: ["21:00"] },
      notes: "Quinta e sábado às 21:00 do servidor (desde a atualização de 04/11/2026).",
    },
    {
      ...base,
      id: id("executors"),
      name: "Executor Tamasa e Argo",
      category: "world-boss",
      timeZone: server,
      durationMinutes: 30,
      schedule: { kind: "weekly", days: [4, 6], times: ["21:30"] },
      notes: "Bosses do Cerco do Artefato, 30 minutos após o início do cerco.",
    },
    {
      ...base,
      id: id("nahma"),
      name: "Lorde Guardião Nahma",
      category: "world-boss",
      timeZone: server,
      durationMinutes: 30,
      schedule: { kind: "weekly", days: [5, 0], times: ["21:00"] },
      notes: "Sexta e domingo às 21:00 do servidor.",
    },
    {
      ...base,
      id: id("daily-reset"),
      name: "Reset diário",
      category: "daily",
      timeZone: "UTC",
      durationMinutes: 1,
      schedule: { kind: "daily", times: ["07:00"] },
      notes: "Voltam masmorras diárias, Pesadelo e missões do dia.",
    },
    {
      ...base,
      id: id("weekly-reset"),
      name: "Reset semanal",
      category: "weekly",
      timeZone: "UTC",
      durationMinutes: 1,
      schedule: { kind: "weekly", days: [3], times: ["07:00"] },
      notes: "Quarta-feira, 07:00 UTC. Voltam limites semanais de masmorras, Pontos do Abismo e lojas.",
    },
  ];
}

/** Agenda da comunidade para todos os servidores suportados. */
export const communityEvents: GameEvent[] = regions.flatMap(eventsFor);
