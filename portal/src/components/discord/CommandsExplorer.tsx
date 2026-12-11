"use client";

import { useMemo, useState } from "react";
import { Copy, Check, Search } from "lucide-react";
import type { BotCommand } from "@/lib/types";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/cn";

export function CommandsExplorer({ commands }: { commands: BotCommand[] }) {
  const [q, setQ] = useState("");
  const [mod, setMod] = useState("Todos");
  const [copied, setCopied] = useState<string | null>(null);
  const modules = useMemo(() => ["Todos", ...Array.from(new Set(commands.map((c) => c.module)))], [commands]);
  const list = commands.filter((c) => (mod === "Todos" || c.module === mod) && (!q || (c.name + c.description + c.module).toLowerCase().includes(q.toLowerCase())));
  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <label className="relative block flex-1">
          <span className="sr-only">Pesquisar comandos</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input type="search" className="input !min-h-12 pl-10" placeholder="Pesquisar comando, módulo ou descrição…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="input md:!w-56" value={mod} onChange={(e) => setMod(e.target.value)} aria-label="Módulo">
          {modules.map((m) => <option key={m}>{m}</option>)}
        </select>
      </div>
      <ul className="divide-y divide-tide/60 border-y border-tide/60">
        {list.map((c) => (
          <li key={c.name} className="grid gap-4 py-6 lg:grid-cols-[16rem_1fr]">
            <div>
              <code className="font-mono text-lg text-antenna">{c.name}</code>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="hud-label">{c.module}</span>
                <StatusBadge status={c.status} />
              </div>
            </div>
            <div className="space-y-3">
              <p className="text-mist">{c.description}</p>
              <p className="text-sm text-fog">
                Uso: <code className="font-mono text-xs text-mist">{c.usage}</code>
                {c.permissions && <> · Permissão: <span className="text-mist">{c.permissions}</span></>}
              </p>
              <ul className="space-y-1.5">
                {c.examples.map((ex) => (
                  <li key={ex} className="flex items-center gap-2">
                    <code className="flex-1 overflow-x-auto bg-night px-3 py-2 font-mono text-xs text-fog">{ex}</code>
                    <button type="button" onClick={() => copy(ex)} aria-label={`Copiar ${ex}`} className={cn("flex h-9 w-9 shrink-0 items-center justify-center", copied === ex ? "text-lime" : "text-dim hover:text-mist")}>
                      {copied === ex ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
        {list.length === 0 && <li className="py-8 text-fog">Nenhum comando encontrado.</li>}
      </ul>
    </div>
  );
}
