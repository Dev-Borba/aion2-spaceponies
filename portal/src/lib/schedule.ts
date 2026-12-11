import type { EventOccurrence, GameEvent } from "./types";

/** Diferença (ms) entre o horário local do fuso `tz` e UTC no instante `date`. */
function tzOffset(tz: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(date).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - (date.getTime() - date.getMilliseconds());
}

/** Converte uma data/hora "de parede" em um fuso para o instante UTC correspondente. */
export function zonedToUtc(y: number, m: number, d: number, hh: number, mm: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let result = guess - tzOffset(tz, new Date(guess));
  result = guess - tzOffset(tz, new Date(result)); // corrige transições de horário de verão
  return new Date(result);
}

function datePartsIn(tz: string, date: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return { y: +p.year, m: +p.month, d: +p.day };
}

const DAY = 86_400_000;

/** Ocorrências de um evento que terminam depois de `from`, dentro de `horizonDays`. */
export function occurrences(event: GameEvent, from: Date, horizonDays = 8): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  const dur = event.durationMinutes * 60_000;
  const push = (start: Date) => {
    const end = new Date(start.getTime() + dur);
    if (end > from && start.getTime() < from.getTime() + horizonDays * DAY) {
      out.push({ event, start, end, active: start <= from && from < end });
    }
  };
  const rule = event.schedule;
  if (rule.kind === "once") {
    push(new Date(rule.startsAt));
    return out;
  }
  for (let offset = -1; offset <= horizonDays; offset++) {
    const { y, m, d } = datePartsIn(event.timeZone, new Date(from.getTime() + offset * DAY));
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (rule.kind === "weekly" && !rule.days.includes(weekday)) continue;
    for (const time of rule.times) {
      const [hh, mm] = time.split(":").map(Number);
      push(zonedToUtc(y, m, d, hh, mm, event.timeZone));
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function upcoming(events: GameEvent[], from: Date, limit = 50, horizonDays = 8) {
  return events
    .flatMap((e) => occurrences(e, from, horizonDays))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.start.getTime() - b.start.getTime())
    .slice(0, limit);
}

export function nextOf(event: GameEvent, from: Date) {
  return occurrences(event, from, 8)[0] ?? null;
}

export function formatCountdown(ms: number) {
  if (ms <= 0) return "00:00:00";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const hms = [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
  return d > 0 ? `${d}d ${hms}` : hms;
}

export function formatTime(date: Date, tz: string, locale = "pt-BR") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(date);
}

export function formatDay(date: Date, tz: string, locale = "pt-BR") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "short", day: "2-digit", month: "short" }).format(date);
}
