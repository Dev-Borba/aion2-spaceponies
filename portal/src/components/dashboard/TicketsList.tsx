"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";

type Ticket = {
  id: string;
  number: number;
  topic: string;
  openerId: string;
  openerName: string;
  channelId: string | null;
  state: "open" | "closed";
  createdAt: string;
  closedAt: string | null;
};

const quando = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "agora há pouco";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "ontem" : d < 30 ? `há ${d} dias` : new Date(iso).toLocaleDateString("pt-BR");
};

/** Lista dos tickets abertos e fechados. Abrir, fechar e reabrir é feito pelos botões no Discord. */
export function TicketsList({ guildId }: { guildId: string }) {
  const [aba, setAba] = useState<"open" | "closed">("open");
  const [lista, setLista] = useState<Ticket[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch(`/api/dashboard/guilds/${guildId}/tickets?state=${aba}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os tickets.");
      setLista(d.tickets);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os tickets.");
    }
    setCarregando(false);
  }, [guildId, aba]);

  useEffect(() => {
    setLista(null);
    void carregar();
  }, [carregar]);

  return (
    <section aria-labelledby="tickets-titulo" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tickets-titulo" className="text-lg font-semibold text-mist">
          Tickets
        </h2>
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label="Situação dos tickets" className="flex rounded border border-tide p-0.5">
            {(
              [
                ["open", "Abertos"],
                ["closed", "Fechados"],
              ] as const
            ).map(([v, t]) => (
              <button key={v} type="button" role="tab" aria-selected={aba === v} onClick={() => setAba(v)} className={cn("min-h-9 rounded px-4 text-sm", aba === v ? "bg-night text-mist" : "text-fog hover:text-mist")}>
                {t}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Atualizar lista" onClick={() => void carregar()} disabled={carregando} className="flex h-10 w-10 items-center justify-center rounded text-fog hover:bg-night hover:text-mist disabled:opacity-50">
            <RefreshCw className={cn("h-4 w-4", carregando && "animate-spin")} aria-hidden />
          </button>
        </div>
      </div>

      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
        </p>
      )}

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando tickets…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="w-14 font-mono text-sm text-fog">#{String(t.number).padStart(4, "0")}</span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="block truncate text-sm text-mist">{t.topic}</span>
                <span className="block text-xs text-dim">
                  {t.openerName || "Membro"} · aberto {quando(t.createdAt)}
                  {t.closedAt ? ` · fechado ${quando(t.closedAt)}` : ""}
                </span>
              </span>
              {t.channelId && (
                <a href={`https://discord.com/channels/${guildId}/${t.channelId}`} target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                  <ExternalLink className="h-4 w-4" aria-hidden /> Ver no Discord
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">{aba === "open" ? "Nenhum ticket aberto agora." : "Nenhum ticket fechado ainda."}</p>
      )}
      <p className="text-xs text-dim">Abrir, fechar, reabrir e apagar é feito pelos botões dentro de cada ticket, no Discord. Mostra os 100 mais recentes.</p>
    </section>
  );
}
