import "server-only";
import { communityEvents } from "@/content/events";
import type { EventsSource, GameEvent, ScheduleRule } from "@/lib/types";
import { botEvents, getBotSchedule, type BotScheduledEvent } from "./bot";

export type EventsResult = { events: GameEvent[]; source: EventsSource; fetchedAt?: string; error?: string };

/** Bot: 1 = segunda … 7 = domingo. Portal: 0 = domingo … 6 = sábado. */
function toRule(e: BotScheduledEvent): ScheduleRule {
  const days = [...new Set(e.weekdays.map((d) => d % 7))].sort((a, b) => a - b);
  return days.length === 7 ? { kind: "daily", times: e.times } : { kind: "weekly", days, times: e.times };
}

/**
 * Agenda do portal. Com o banco do bot configurado, os eventos SA usam exatamente os horários
 * que o bot sincronizou (shugo_schedule_cache) — os mesmos que disparam os alertas no Discord.
 * Nome, categoria e notas continuam do portal. Eventos sem equivalente no bot e a região Global
 * seguem com a agenda própria do portal (src/content/events.ts).
 */
export async function getEvents(): Promise<EventsResult> {
  try {
    const bot = await getBotSchedule();
    if (!bot) return { events: communityEvents, source: "community" };
    const byPortalId = new Map<string, BotScheduledEvent>(
      bot.events.flatMap((e) => {
        const link = botEvents.find((b) => b.id === e.eventId);
        return link ? [[link.portalId, e] as const] : [];
      }),
    );
    const events = communityEvents.map((ev) => {
      const b = byPortalId.get(ev.id);
      if (!b) return ev;
      return { ...ev, timeZone: b.timezone, durationMinutes: Math.max(1, b.durationMinutes), schedule: toRule(b), source: { label: "Agenda da MABEL" } } satisfies GameEvent;
    });
    return { events, source: "mabel-bot", fetchedAt: bot.fetchedAt };
  } catch (e) {
    console.error("[agenda] banco do bot indisponível:", e instanceof Error ? e.message : e);
    return { events: communityEvents, source: "community", error: "Agenda do bot indisponível" };
  }
}
