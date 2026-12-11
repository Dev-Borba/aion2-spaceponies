"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Filter, Globe2, MapPin, Radio } from "lucide-react";
import { SCHEDULE_REVIEWED_AT, categoryLabel, categoryOrder, regions, type RegionId } from "@/content/events";

const regionIds = regions.map((r) => r.id) as RegionId[];
import { formatCountdown, formatDay, formatTime, upcoming } from "@/lib/schedule";
import type { EventCategory, EventOccurrence, EventsSource, GameEvent } from "@/lib/types";
import { site } from "@/lib/site";
import { cn } from "@/lib/cn";
import { useNow, useRegion, useTimeZone } from "@/components/ui/useNow";

const categories = categoryOrder.filter((c) => c !== "special") as EventCategory[];
export const timeZones = [
  "America/Sao_Paulo",
  "America/Manaus",
  "America/Argentina/Buenos_Aires",
  "America/Santiago",
  "America/Bogota",
  "America/Mexico_City",
  "America/New_York",
  "Europe/Lisbon",
  "UTC",
];

const catColor: Record<EventCategory, string> = {
  "world-boss": "bg-danger",
  shugo: "bg-antenna",
  invasion: "bg-ember",
  rift: "bg-aurora",
  abyss: "bg-rune",
  pvp: "bg-mane",
  daily: "bg-mist",
  weekly: "bg-lime",
  special: "bg-gold",
};

const reviewed = new Date(SCHEDULE_REVIEWED_AT + "T12:00:00Z").toLocaleDateString("pt-BR");

/** Aviso honesto sobre a origem dos horários. */
export function ScheduleSourceNote({ source, className }: { source: EventsSource; className?: string }) {
  return (
    <p className={cn("text-xs leading-relaxed text-dim", className)}>
      {source === "mabel-bot" ? "Mesma agenda que dispara os alertas da MABEL no Discord." : <>Agenda mantida pela MABEL e revisada em {reviewed}.</>} A NCSOFT não publica uma tabela oficial completa, então os horários podem mudar com as atualizações — se o jogo mostrar outro horário, vale o do jogo.
    </p>
  );
}

export function CategoryDot({ category }: { category: EventCategory }) {
  return <span className={cn("inline-block h-2 w-2 shrink-0 rotate-45", catColor[category])} aria-hidden />;
}

function StatusPill({ occ, now }: { occ: EventOccurrence; now: Date }) {
  const diff = occ.start.getTime() - now.getTime();
  if (occ.start <= now && now < occ.end)
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-lime">
        <Radio className="h-3.5 w-3.5 animate-[pulse-dot_1.6s_ease-in-out_infinite]" aria-hidden /> Ativo
      </span>
    );
  if (diff <= 30 * 60_000) return <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-antenna">Em breve</span>;
  return <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-dim">Agendado</span>;
}

export function EventTracker({ events, source, compact = false }: { events: GameEvent[]; source: EventsSource; compact?: boolean }) {
  const now = useNow();
  const [tz, setTz] = useTimeZone(site.defaultTimeZone);
  const [region, setRegion] = useRegion<RegionId>(site.defaultRegion, regionIds);
  // Shugo e Invasão acontecem toda hora: começam desligados para não esconder o resto da agenda.
  const [active, setActive] = useState<Set<EventCategory>>(new Set(categories.filter((c) => c !== "shugo" && c !== "invasion")));
  const serverTz = regions.find((r) => r.id === region)?.serverTimeZone ?? "UTC";

  const filtered = useMemo(() => events.filter((e) => e.region === region && active.has(e.category)), [events, region, active]);
  // Recalcula a lista a cada minuto (contagens usam `now` a cada segundo)
  const minuteKey = now ? Math.floor(now.getTime() / 60_000) : 0;
  const list = useMemo(() => (now ? upcoming(filtered, now, compact ? 5 : 80) : []), [filtered, minuteKey, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (c: EventCategory) =>
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(c) && next.size > 1) next.delete(c);
      else next.add(c);
      return next;
    });

  const live = list.filter((o) => now && o.start <= now && now < o.end);
  const next = list.filter((o) => !(now && o.start <= now && now < o.end));
  const tzOptions = Array.from(new Set([tz, ...timeZones]));

  if (compact) {
    return (
      <div>
        <ol className="divide-y divide-tide/60 border-y border-tide/60">
          {!now && Array.from({ length: 5 }, (_, i) => <li key={i} className="h-16 animate-pulse bg-night/40" />)}
          {now &&
            list.map((o) => (
              <li key={o.event.id + o.start.toISOString()} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 py-4">
                <CategoryDot category={o.event.category} />
                <div className="min-w-0">
                  <p className="truncate text-mist">{o.event.name}</p>
                  <p className="text-xs text-dim">
                    {categoryLabel[o.event.category]} · {formatDay(o.start, tz)} · {formatTime(o.start, tz)}
                  </p>
                </div>
                <div className="text-right">
                  <StatusPill occ={o} now={now} />
                  <p className="font-mono text-sm tabular-nums text-mist">{o.start <= now ? formatCountdown(o.end.getTime() - now.getTime()) : formatCountdown(o.start.getTime() - now.getTime())}</p>
                </div>
              </li>
            ))}
        </ol>
        <ScheduleSourceNote source={source} className="mt-4" />
        <Link href="/aion2/events" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-ember hover:text-antenna">
          Abrir Event Tracker completo →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <ScheduleSourceNote source={source} className="max-w-3xl border-l-2 border-gold/60 pl-4 !text-sm" />

      {/* Barra de controles */}
      <div className="flex flex-col gap-5 border-y border-tide/60 py-5 lg:flex-row lg:items-end lg:justify-between">
        <fieldset>
          <legend className="hud-label mb-3 flex items-center gap-2">
            <Filter className="h-3.5 w-3.5" aria-hidden /> Categorias
          </legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={active.has(c)}
                onClick={() => toggle(c)}
                className={cn("flex min-h-10 items-center gap-2 border px-3 text-sm transition-colors", active.has(c) ? "border-mist/40 text-mist" : "border-tide text-dim line-through")}
              >
                <CategoryDot category={c} />
                {categoryLabel[c]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-4">
          <label className="block min-w-48">
            <span className="hud-label mb-2 flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5" aria-hidden /> Servidor
            </span>
            <select className="input" value={region} onChange={(e) => setRegion(e.target.value as RegionId)}>
              {regions.map((r) => (
                <option key={r.id} value={r.id} disabled={!r.enabled}>
                  {r.label}
                  {!r.enabled ? " (em breve)" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="min-w-36">
            <span className="hud-label mb-2 block">Relógio do servidor</span>
            <p className="flex min-h-11 items-center font-mono text-lg tabular-nums text-antenna">{now ? formatTime(now, serverTz) : "--:--"}</p>
          </div>
          <label className="block min-w-56">
            <span className="hud-label mb-2 flex items-center gap-2">
              <Globe2 className="h-3.5 w-3.5" aria-hidden /> Fuso horário
            </span>
            <select className="input" value={tz} onChange={(e) => setTz(e.target.value)}>
              {tzOptions.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Ativos agora */}
      <section aria-labelledby="ativos">
        <h2 id="ativos" className="hud-label mb-4 flex items-center gap-2 !text-lime">
          <Radio className="h-3.5 w-3.5" aria-hidden /> Ativos agora · {live.length}
        </h2>
        {live.length === 0 ? (
          <p className="text-sm text-dim">Nenhum evento ativo neste momento.</p>
        ) : (
          <ul className="grid gap-px bg-tide/50 md:grid-cols-2">
            {live.map((o) => (
              <li key={o.event.id} className="bg-night p-5">
                <div className="flex items-center gap-2">
                  <CategoryDot category={o.event.category} />
                  <span className="hud-label">{categoryLabel[o.event.category]}</span>
                </div>
                <p className="mt-2 font-display text-xl text-mist">{o.event.name}</p>
                <p className="mt-1 text-sm text-fog">
                  Termina às {formatTime(o.end, tz)} · faltam <span className="font-mono tabular-nums text-lime">{now && formatCountdown(o.end.getTime() - now.getTime())}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Próximos */}
      <section aria-labelledby="proximos">
        <h2 id="proximos" className="hud-label mb-4 flex items-center gap-2">
          <Clock className="h-3.5 w-3.5" aria-hidden /> Próximos eventos
        </h2>
        <div className="overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-tide text-dim">
              <tr>
                <th scope="col" className="py-3 pr-4 font-normal">Evento</th>
                <th scope="col" className="py-3 pr-4 font-normal">Categoria</th>
                <th scope="col" className="py-3 pr-4 font-normal">Início</th>
                <th scope="col" className="py-3 pr-4 font-normal">Término</th>
                <th scope="col" className="py-3 pr-4 font-normal">Status</th>
                <th scope="col" className="py-3 text-right font-normal">Contagem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tide/50">
              {!now && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-dim">
                    Calculando horários…
                  </td>
                </tr>
              )}
              {now &&
                next.map((o) => (
                  <tr key={o.event.id + o.start.toISOString()} className="hover:bg-night/60">
                    <td className="py-3 pr-4 text-mist">
                      {o.event.name}
                      {o.event.notes && <span className="mt-0.5 block max-w-xs text-xs leading-snug text-dim">{o.event.notes}</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-2 text-fog">
                        <CategoryDot category={o.event.category} />
                        {categoryLabel[o.event.category]}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-fog">
                      {formatDay(o.start, tz)} · <span className="font-mono tabular-nums text-mist">{formatTime(o.start, tz)}</span>
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-fog">{formatTime(o.end, tz)}</td>
                    <td className="py-3 pr-4">
                      <StatusPill occ={o} now={now} />
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-mist">{formatCountdown(o.start.getTime() - now.getTime())}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {now && next.length === 0 && <p className="py-6 text-sm text-dim">Nenhum evento nos próximos dias para os filtros selecionados.</p>}
      </section>

      <p className="text-xs text-dim">Horários exibidos em {tz.replace(/_/g, " ")}.</p>
    </div>
  );
}
