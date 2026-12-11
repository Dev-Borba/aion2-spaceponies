"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { newsKindLabel } from "@/content/news";
import type { NewsItem, NewsKind } from "@/lib/types";
import { cn } from "@/lib/cn";
import { StatusBadge } from "./StatusBadge";
import { NewsAnchor, newsDate } from "./NewsAnchor";
import { ExternalLink } from "lucide-react";

export function NewsList({ items }: { items: NewsItem[] }) {
  const [kind, setKind] = useState<NewsKind | "all">("all");
  const [q, setQ] = useState("");
  const list = useMemo(
    () =>
      items
        .filter((n) => kind === "all" || n.kind === kind)
        .filter((n) => !q || (n.title + n.summary).toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
    [items, kind, q],
  );
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
          {(["all", ...Object.keys(newsKindLabel)] as (NewsKind | "all")[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("min-h-10 border px-3 text-sm", kind === k ? "border-gold text-ember" : "border-tide text-fog hover:text-mist")}>
              {k === "all" ? "Todas" : newsKindLabel[k]}
            </button>
          ))}
        </div>
        <label className="relative block lg:w-72">
          <span className="sr-only">Pesquisar notícias</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input type="search" className="input pl-10" placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <ul className="divide-y divide-tide/60 border-y border-tide/60">
        {list.map((n) => (
          <li key={n.slug}>
            <NewsAnchor item={n} className="group grid gap-2 py-6 md:grid-cols-[9rem_1fr_14rem] md:gap-8">
              <time dateTime={n.publishedAt} className="font-mono text-xs text-dim">{newsDate(n)}</time>
              <span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="hud-label">{newsKindLabel[n.kind]}</span>
                  {n.demo && <StatusBadge status="demo" />}
                  {n.language === "en" && <span className="border border-tide px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-dim">em inglês</span>}
                </span>
                <span className="mt-2 block font-display text-xl text-mist group-hover:text-ember md:text-2xl">{n.title}</span>
                <span className="mt-1 block text-sm text-fog">{n.summary}</span>
              </span>
              <span className="flex items-start gap-1.5 text-xs text-dim md:justify-end md:text-right">
                Fonte: {n.source.label}
                {n.externalUrl && <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-label="abre o site oficial em nova aba" />}
              </span>
            </NewsAnchor>
          </li>
        ))}
        {list.length === 0 && <li className="py-8 text-fog">Nenhuma notícia encontrada.</li>}
      </ul>
    </div>
  );
}
