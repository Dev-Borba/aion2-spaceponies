import type { WorldBoss } from "@/lib/types";
import { scheduleSource } from "./events";

/**
 * Bosses de campo com horário conhecido pela comunidade (ver src/content/events.ts).
 * Local e recompensas ficam vazios até termos uma fonte confiável — não inventamos esses dados.
 * O horário vem da agenda: id do evento = "<servidor>-<eventKey>".
 */
export const worldBosses: WorldBoss[] = [
  {
    slug: "vigilante-kaira",
    name: "Vigilante Kaira",
    location: null,
    eventKey: "kaira",
    rewards: [],
    info: "Boss de campo que surge a cada 3 horas, a partir de 01:00 UTC — o mesmo horário em todos os servidores.",
    demo: false,
    source: scheduleSource,
  },
  {
    slug: "executor-tamasa-e-argo",
    name: "Executor Tamasa e Argo",
    location: null,
    eventKey: "executors",
    rewards: [],
    info: "Bosses do Cerco do Artefato: aparecem às 21:30 do servidor, às quintas e sábados.",
    demo: false,
    source: scheduleSource,
  },
  {
    slug: "lorde-guardiao-nahma",
    name: "Lorde Guardião Nahma",
    location: null,
    eventKey: "nahma",
    rewards: [],
    info: "Surge às sextas e domingos, às 21:00 do servidor.",
    demo: false,
    source: scheduleSource,
  },
];
