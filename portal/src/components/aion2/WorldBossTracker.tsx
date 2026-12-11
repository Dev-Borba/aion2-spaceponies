"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, MapPin, Skull } from "lucide-react";
import { formatCountdown, formatDay, formatTime, nextOf } from "@/lib/schedule";
import type { GameEvent, WorldBoss } from "@/lib/types";
import { site } from "@/lib/site";
import { cn } from "@/lib/cn";
import { useNow, useRegion, useTimeZone } from "@/components/ui/useNow";
import { regions, type RegionId } from "@/content/events";

const regionIds = regions.map((r) => r.id) as RegionId[];
const eventFor = (events: GameEvent[], b: WorldBoss, region: RegionId) => events.find((e) => e.id === `${region.toLowerCase()}-${b.eventKey}`);
import { StatusBadge } from "@/components/ui/StatusBadge";

type NotifyPrefs = Record<string, { enabled: boolean; lead: number }>;
const KEY = "mabel_boss_notify";

/**
 * Notificações reais do navegador (Notification API), disparadas enquanto o portal estiver aberto.
 * Para avisos com o navegador fechado, use os alertas da MABEL no Discord (dashboard).
 */
function useBossNotifications(bosses: WorldBoss[], events: GameEvent[], now: Date | null, region: RegionId) {
  const [prefs, setPrefs] = useState<NotifyPrefs>({});
  const fired = useRef(new Set<string>());

  useEffect(() => {
    try {
      setPrefs(JSON.parse(localStorage.getItem(KEY) || "{}"));
    } catch {}
  }, []);

  const update = async (slug: string, next: { enabled: boolean; lead: number }) => {
    if (next.enabled && "Notification" in window && Notification.permission === "default") {
      const p = await Notification.requestPermission();
      if (p !== "granted") next = { ...next, enabled: false };
    }
    setPrefs((prev) => {
      const v = { ...prev, [slug]: next };
      localStorage.setItem(KEY, JSON.stringify(v));
      return v;
    });
  };

  useEffect(() => {
    if (!now || !("Notification" in window) || Notification.permission !== "granted") return;
    for (const b of bosses) {
      const pref = prefs[b.slug];
      const ev = eventFor(events, b, region);
      if (!pref?.enabled || !ev) continue;
      const occ = nextOf(ev, now);
      if (!occ) continue;
      const diff = occ.start.getTime() - now.getTime();
      const key = `${b.slug}-${occ.start.toISOString()}`;
      if (diff > 0 && diff <= pref.lead * 60_000 && !fired.current.has(key)) {
        fired.current.add(key);
        new Notification(`${b.name} em ${Math.ceil(diff / 60_000)} min`, { body: b.location ?? "AION 2 · MABEL", icon: "/icon.svg", tag: key });
      }
    }
  }, [now, prefs, bosses, events, region]);

  return [prefs, update] as const;
}

export function WorldBossTracker({ bosses, events, demo }: { bosses: WorldBoss[]; events: GameEvent[]; demo: boolean }) {
  const now = useNow();
  const [tz] = useTimeZone(site.defaultTimeZone);
  const [region, setRegion] = useRegion<RegionId>(site.defaultRegion, regionIds);
  const [prefs, update] = useBossNotifications(bosses, events, now, region);

  return (
    <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Servidor">
      <span className="hud-label mr-2">Servidor</span>
      {regions.map((r) => (
        <button key={r.id} type="button" role="radio" aria-checked={region === r.id} onClick={() => setRegion(r.id)} className={cn("min-h-10 border px-3 text-sm transition-colors", region === r.id ? "border-ember/70 text-mist" : "border-tide text-dim hover:text-fog")}>
          {r.label}
        </button>
      ))}
    </div>
    <ul className="grid gap-px bg-tide/50 lg:grid-cols-2 lg:[&>li:last-child:nth-child(odd)]:col-span-2">
      {bosses.map((b) => {
        const ev = eventFor(events, b, region);
        const occ = ev && now ? nextOf(ev, now) : null;
        const live = occ && now ? occ.start <= now && now < occ.end : false;
        const pref = prefs[b.slug] ?? { enabled: false, lead: 10 };
        return (
          <li key={b.slug} className="flex flex-col bg-abyss">
            <div className="grid grid-cols-[6rem_1fr] gap-5 p-5 md:grid-cols-[8rem_1fr] md:p-7">
              <div className="flex aspect-square items-center justify-center border border-tide bg-night" aria-hidden>
                {b.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Skull className="h-10 w-10 text-dim" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {b.demo && <StatusBadge status="demo" />}
                  <span className="hud-label">{b.demo ? "Demonstração" : "Agenda da MABEL"}</span>
                </div>
                <h3 className="mt-2 font-display text-2xl text-mist">
                  <Link href={`/aion2/world-bosses/${b.slug}`} className="hover:text-ember">
                    {b.name}
                  </Link>
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-fog">
                  <MapPin className="h-3.5 w-3.5" aria-hidden /> {b.location ?? "Local ainda não catalogado"}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-3 border-t border-tide/60 text-sm">
              <div className="border-r border-tide/60 p-4">
                <dt className="hud-label">Status</dt>
                <dd className={cn("mt-1", live ? "text-lime" : "text-mist")}>{!now ? "…" : live ? "Ativo" : occ ? "Aguardando" : "Sem agenda"}</dd>
              </div>
              <div className="border-r border-tide/60 p-4">
                <dt className="hud-label">Surgimento</dt>
                <dd className="mt-1 text-mist">{occ ? `${formatDay(occ.start, tz)} ${formatTime(occ.start, tz)}` : "—"}</dd>
              </div>
              <div className="p-4">
                <dt className="hud-label">{live ? "Termina em" : "Contagem"}</dt>
                <dd className="mt-1 font-mono tabular-nums text-antenna">{occ && now ? formatCountdown((live ? occ.end : occ.start).getTime() - now.getTime()) : "—"}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-3 border-t border-tide/60 p-4">
              <button
                type="button"
                aria-pressed={pref.enabled}
                onClick={() => update(b.slug, { ...pref, enabled: !pref.enabled })}
                className={cn("btn !min-h-10 !px-3", pref.enabled ? "btn-primary" : "btn-ghost")}
              >
                {pref.enabled ? <Bell className="h-4 w-4" aria-hidden /> : <BellOff className="h-4 w-4" aria-hidden />}
                {pref.enabled ? "Notificação ativa" : "Notificar no navegador"}
              </button>
              <label className="flex items-center gap-2 text-sm text-fog">
                Antecedência
                <select className="input !min-h-10 !w-auto" value={pref.lead} onChange={(e) => update(b.slug, { ...pref, lead: Number(e.target.value) })}>
                  {[5, 10, 15, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </li>
        );
      })}
      {bosses.length === 0 && <li className="bg-abyss p-8 text-fog">Nenhum World Boss cadastrado.</li>}
      {demo && null}
    </ul>
    </div>
  );
}
