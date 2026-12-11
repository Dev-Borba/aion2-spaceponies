"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BadgeCheck, Search, Star } from "lucide-react";
import { ClassCrest } from "@/components/aion2/ClassCrest";
import { classes } from "@/content/classes";
import { factionLabel, factions, gameRegions, regionLabel, type PublicCharacter } from "@/content/legion";
import { cn } from "@/lib/cn";

const nf = new Intl.NumberFormat("pt-BR");
const classOf = (slug: string) => classes.find((c) => c.slug === slug) ?? classes[0];
const ORDENS = { cp: "Combat power", il: "Nível de item" } as const;
type Ordem = keyof typeof ORDENS;
const valor = (c: PublicCharacter, o: Ordem) => (o === "cp" ? c.combatPower : (c.itemLevel ?? -1));

export function LegionBoard({ characters }: { characters: PublicCharacter[] }) {
  const [cls, setCls] = useState<string | null>(null);
  const [faction, setFaction] = useState<string>("all");
  const [region, setRegion] = useState<string>("all");
  const [onlyMain, setOnlyMain] = useState(false);
  const [q, setQ] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("cp");

  const sorted = useMemo(() => [...characters].sort((a, b) => valor(b, ordem) - valor(a, ordem) || b.combatPower - a.combatPower), [characters, ordem]);
  const counts = useMemo(() => Object.fromEntries(classes.map((c) => [c.slug, characters.filter((x) => x.classSlug === c.slug).length])), [characters]);
  const maxCount = Math.max(1, ...Object.values(counts));
  const rows = sorted.filter(
    (c) =>
      (!cls || c.classSlug === cls) &&
      (faction === "all" || c.faction === faction) &&
      (region === "all" || c.region === region) &&
      (!onlyMain || c.isMain) &&
      (!q || (c.name + " " + c.server).toLowerCase().includes(q.toLowerCase())),
  );

  if (characters.length === 0)
    return (
      <div className="border border-dashed border-tide p-10 text-center md:p-16">
        <p className="font-display text-2xl text-mist">A legião ainda está se formando.</p>
        <p className="mx-auto mt-3 max-w-md text-fog">Seja o primeiro: cadastre seu personagem com o login do Discord e apareça no ranking da SpacePonies.</p>
        <Link href="/dashboard/personagens" className="btn btn-primary mt-8">Cadastrar meu personagem</Link>
      </div>
    );

  const top = [...characters].sort((a, b) => b.combatPower - a.combatPower)[0];
  const conferidos = characters.filter((c) => c.verifiedAt).length;
  const represented = Object.values(counts).filter((n) => n > 0).length;

  return (
    <div className="space-y-12">
      <dl className="grid gap-px bg-tide/50 sm:grid-cols-3">
        <div className="bg-abyss p-6">
          <dt className="hud-label">Personagens</dt>
          <dd className="mt-2 font-display text-4xl text-mist">{characters.length}</dd>
          <dd className="mt-1 text-sm text-fog">{conferidos} conferido{conferidos === 1 ? "" : "s"} no jogo</dd>
        </div>
        <div className="bg-abyss p-6">
          <dt className="hud-label">Maior combat power</dt>
          <dd className="mt-2 font-mono text-3xl tabular-nums text-antenna">{nf.format(top.combatPower)}</dd>
          <dd className="mt-1 text-sm text-fog">{top.name} · {classOf(top.classSlug).name}</dd>
        </div>
        <div className="bg-abyss p-6">
          <dt className="hud-label">Classes na legião</dt>
          <dd className="mt-2 font-display text-4xl text-mist">{represented}<span className="text-xl text-dim"> / {classes.length}</span></dd>
        </div>
      </dl>

      <section aria-labelledby="dist">
        <h2 id="dist" className="hud-label mb-4">Composição — toque numa classe para filtrar</h2>
        <ul className="grid grid-cols-4 gap-px bg-tide/50 md:grid-cols-8">
          {classes.map((c) => (
            <li key={c.slug} className="bg-abyss">
              <button type="button" aria-pressed={cls === c.slug} onClick={() => setCls(cls === c.slug ? null : c.slug)} className={cn("flex w-full flex-col items-center gap-2 p-3 transition-colors hover:bg-night", cls === c.slug && "bg-night", cls && cls !== c.slug && "opacity-45")}>
                <ClassCrest c={c} className="w-12" />
                <span className="text-xs text-fog">{c.name}</span>
                <span className="h-1 w-full bg-tide/60">
                  <span className="block h-full" style={{ width: `${(counts[c.slug] / maxCount) * 100}%`, background: c.accent }} />
                </span>
                <span className="font-mono text-xs tabular-nums text-mist">{counts[c.slug]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rank" className="space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="rank" className="font-display text-3xl text-mist">Ranking de {ORDENS[ordem].toLowerCase()}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <select className="input !w-auto" aria-label="Ordenar por" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
              {Object.entries(ORDENS).map(([k, label]) => <option key={k} value={k}>Ordenar por {label.toLowerCase()}</option>)}
            </select>
            <select className="input !w-auto" aria-label="Facção" value={faction} onChange={(e) => setFaction(e.target.value)}>
              <option value="all">Todas as facções</option>
              {factions.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
            <select className="input !w-auto" aria-label="Região" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="all">Todas as regiões</option>
              {gameRegions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
            <label className="flex min-h-11 items-center gap-2 text-sm text-fog">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-lime)]" checked={onlyMain} onChange={(e) => setOnlyMain(e.target.checked)} /> Só principais
            </label>
            <label className="relative block">
              <span className="sr-only">Buscar personagem</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
              <input type="search" className="input !w-56 pl-10" placeholder="Nome ou servidor…" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-tide text-dim">
              <tr>
                <th scope="col" className="w-14 py-3 pr-3 font-normal">#</th>
                <th scope="col" className="py-3 pr-4 font-normal">Personagem</th>
                <th scope="col" className="py-3 pr-4 font-normal">Classe</th>
                <th scope="col" className="py-3 pr-4 font-normal">Servidor</th>
                <th scope="col" className="py-3 pr-4 text-right font-normal">Nível</th>
                <th scope="col" className="py-3 pr-4 text-right font-normal">Nível de item</th>
                <th scope="col" className="py-3 pr-4 text-right font-normal">Combat power</th>
                <th scope="col" className="py-3 text-right font-normal">7 dias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tide/50">
              {rows.map((c) => {
                const k = classOf(c.classSlug);
                const pos = sorted.indexOf(c) + 1;
                return (
                  <tr key={c.id} className="hover:bg-night/60">
                    <td className={cn("py-3 pr-3 font-mono tabular-nums", pos <= 3 ? "text-gold" : "text-dim")}>{pos}</td>
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-2 text-mist">
                        {c.sheetPath ? (
                          <Link href={c.sheetPath} className="underline-offset-4 hover:text-antenna hover:underline">{c.name}</Link>
                        ) : (
                          c.name
                        )}
                        {c.verifiedAt && (
                          <BadgeCheck className="h-3.5 w-3.5 text-lime" role="img" aria-label="conferido no jogo">
                            <title>{`Conferido no jogo em ${new Date(c.verifiedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`}</title>
                          </BadgeCheck>
                        )}
                        {c.isMain && <Star className="h-3.5 w-3.5 text-gold" aria-label="personagem principal" />}
                      </span>
                      <span className="text-xs text-dim">
                        {factionLabel(c.faction)}
                        {c.legion && ` · ${c.legion}`}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-2 text-fog">
                        <ClassCrest c={k} className="w-8" />
                        {k.name}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-fog">
                      {c.server}
                      <span className="block text-xs text-dim">{regionLabel(c.region)}</span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-fog">{c.level}</td>
                    <td className={cn("py-3 pr-4 text-right font-mono tabular-nums", ordem === "il" ? "text-antenna" : "text-fog")}>{c.itemLevel !== null ? nf.format(c.itemLevel) : "—"}</td>
                    <td className={cn("py-3 pr-4 text-right font-mono tabular-nums", ordem === "cp" ? "text-antenna" : "text-fog")}>{nf.format(c.combatPower)}</td>
                    <td className={cn("py-3 text-right font-mono text-xs tabular-nums", c.cpDelta7d ? (c.cpDelta7d > 0 ? "text-lime" : "text-danger") : "text-dim")}>
                      {c.cpDelta7d ? `${c.cpDelta7d > 0 ? "▲" : "▼"} ${nf.format(Math.abs(c.cpDelta7d))}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-8 text-center text-sm text-dim">Nenhum personagem com esses filtros.</p>}
        </div>
      </section>
    </div>
  );
}
