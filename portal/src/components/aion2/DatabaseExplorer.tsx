"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { dbCategories, rarities } from "@/content/database";
import type { DbCategory, DbEntry } from "@/lib/types";
import { cn } from "@/lib/cn";
import { StatusBadge } from "@/components/ui/StatusBadge";

const rarityColor: Record<string, string> = {
  comum: "text-fog",
  incomum: "text-lime",
  raro: "text-aurora",
  heroico: "text-rune",
  lendario: "text-gold",
  mitico: "text-danger",
};

function normalize(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function DatabaseExplorer({ entries }: { entries: DbEntry[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<DbCategory | "all">("all");
  const [rarity, setRarity] = useState<string>("all");
  const [minLevel, setMinLevel] = useState(0);
  const [maxLevel, setMaxLevel] = useState(100);
  const [sort, setSort] = useState<"name" | "level">("name");

  const results = useMemo(() => {
    const nq = normalize(q.trim());
    return entries
      .filter((e) => cat === "all" || e.category === cat)
      .filter((e) => rarity === "all" || e.rarity === rarity)
      .filter((e) => (e.level ?? 0) >= minLevel && (e.level ?? 0) <= maxLevel)
      .filter((e) => !nq || normalize([e.name, e.description, ...e.tags].join(" ")).includes(nq))
      .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "pt-BR") : (b.level ?? 0) - (a.level ?? 0)));
  }, [entries, q, cat, rarity, minLevel, maxLevel, sort]);

  const counts = useMemo(() => Object.fromEntries(dbCategories.map((c) => [c.id, entries.filter((e) => e.category === c.id).length])), [entries]);

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <aside className="space-y-6">
        <div>
          <h2 className="hud-label mb-3">Categorias</h2>
          <ul className="space-y-0.5">
            <li>
              <button type="button" onClick={() => setCat("all")} className={cn("flex min-h-10 w-full items-center justify-between px-3 text-left text-sm", cat === "all" ? "bg-night text-ember" : "text-fog hover:text-mist")}>
                Todas <span className="font-mono text-xs text-dim">{entries.length}</span>
              </button>
            </li>
            {dbCategories.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setCat(c.id)} className={cn("flex min-h-10 w-full items-center justify-between px-3 text-left text-sm", cat === c.id ? "bg-night text-ember" : "text-fog hover:text-mist")}>
                  {c.label} <span className="font-mono text-xs text-dim">{counts[c.id]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar por nome, descrição ou tag…" aria-label="Pesquisar na database" className="input !min-h-12 pl-10" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Limpar pesquisa" className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-dim hover:text-mist">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <details className="mt-4 border border-tide/60 p-4" open>
          <summary className="hud-label cursor-pointer">Filtros avançados</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-sm text-fog">
              Raridade
              <select className="input mt-1" value={rarity} onChange={(e) => setRarity(e.target.value)}>
                <option value="all">Todas</option>
                {rarities.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-fog">
              Nível mínimo
              <input type="number" min={0} max={100} className="input mt-1" value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value) || 0)} />
            </label>
            <label className="block text-sm text-fog">
              Nível máximo
              <input type="number" min={0} max={100} className="input mt-1" value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value) || 100)} />
            </label>
            <label className="block text-sm text-fog">
              Ordenar por
              <select className="input mt-1" value={sort} onChange={(e) => setSort(e.target.value as "name" | "level")}>
                <option value="name">Nome</option>
                <option value="level">Nível</option>
              </select>
            </label>
          </div>
        </details>

        <p className="mt-6 text-sm text-dim" aria-live="polite">
          {results.length} resultado{results.length === 1 ? "" : "s"}
        </p>
        <div className="mt-3 overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-tide text-dim">
              <tr>
                <th scope="col" className="py-3 pr-4 font-normal">Nome</th>
                <th scope="col" className="py-3 pr-4 font-normal">Categoria</th>
                <th scope="col" className="py-3 pr-4 font-normal">Raridade</th>
                <th scope="col" className="py-3 pr-4 font-normal">Nível</th>
                <th scope="col" className="py-3 font-normal">Origem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tide/50">
              {results.map((e) => (
                <tr key={e.slug} className="hover:bg-night/60">
                  <td className="py-3 pr-4">
                    <Link href={`/aion2/database/${e.slug}`} className="text-mist hover:text-ember">
                      {e.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-fog">{dbCategories.find((c) => c.id === e.category)?.label}</td>
                  <td className={cn("py-3 pr-4 capitalize", e.rarity ? rarityColor[e.rarity] : "text-dim")}>{e.rarity ?? "—"}</td>
                  <td className="py-3 pr-4 font-mono text-fog">{e.level || "—"}</td>
                  <td className="py-3">{e.demo ? <StatusBadge status="demo" /> : <span className="text-xs text-fog">{e.source?.label}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
