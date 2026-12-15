"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Send, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Cfg = { enabled: boolean; channelId: string | null; mentionRoleId: string | null; revision: number };
type Aviso = { id: string; area: string; title: string; message: string; delivered: boolean; createdAt: string };
type Item = { id: string; name: string };

const areas: Record<string, string> = {
  logs: "Logs",
  moderation: "Moderação",
  voice: "Salas de voz",
  announcements: "Anúncios",
  tickets: "Tickets",
  roles: "Cargos por botões",
  welcome: "Boas-vindas",
  leave: "Despedidas",
  alerts: "Alertas de eventos",
  shugo: "Shugo",
  channels: "Canais",
  ranking: "Ranking semanal",
  test: "Teste",
};

/** Mostra **negrito** e menções <#canal>, <@pessoa> e <@&cargo> de forma legível, sem HTML. */
function Texto({ t, canais, cargos }: { t: string; canais: Map<string, string>; cargos: Map<string, string> }) {
  const partes = t.split(/(\*\*[^*]+\*\*|<#\d+>|<@&\d+>|<@!?\d+>)/g);
  return (
    <>
      {partes.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**")) return <strong key={i} className="text-mist">{p.slice(2, -2)}</strong>;
        const canal = p.match(/^<#(\d+)>$/);
        if (canal) return <span key={i} className="text-mist">#{canais.get(canal[1]) ?? "canal"}</span>;
        const cargo = p.match(/^<@&(\d+)>$/);
        if (cargo) return <span key={i} className="text-mist">@{cargos.get(cargo[1]) ?? "cargo"}</span>;
        if (/^<@!?\d+>$/.test(p)) return <span key={i} className="text-mist">um membro</span>;
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

export function NoticesManager({ guildId }: { guildId: string }) {
  const url = `/api/dashboard/guilds/${guildId}/notices`;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [form, setForm] = useState<Omit<Cfg, "revision">>({ enabled: true, channelId: null, mentionRoleId: null });
  const [canais, setCanais] = useState<Item[] | null>(null);
  const [cargos, setCargos] = useState<Item[] | null>(null);
  const [lista, setLista] = useState<Aviso[]>([]);
  const [proxima, setProxima] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"salvar" | "testar" | "mais" | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os avisos.");
      setCfg(d.settings);
      setForm({ enabled: d.settings.enabled, channelId: d.settings.channelId, mentionRoleId: d.settings.mentionRoleId });
      setCanais(d.channels);
      setCargos(d.roles);
      setLista(d.notices);
      setProxima(d.next);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os avisos.");
    }
  }, [url]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const mapaCanais = new Map((canais ?? []).map((c) => [c.id, c.name]));
  const mapaCargos = new Map((cargos ?? []).map((c) => [c.id, c.name]));
  const mudou = cfg !== null && (cfg.enabled !== form.enabled || cfg.channelId !== form.channelId || cfg.mentionRoleId !== form.mentionRoleId);

  const salvar = async () => {
    setOcupado("salvar");
    setOk(null);
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: cfg!.revision, settings: form }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setOcupado(null);
    if (!r?.ok) {
      if (r?.status === 409) await carregar();
      setErro(d?.error ?? "Não foi possível salvar.");
      return;
    }
    setErro(null);
    setCfg(d.settings);
    setOk(form.enabled ? "Salvo. A MABEL passa a avisar nesse canal em até 30 segundos. Use “Mandar aviso de teste” para conferir." : "Salvo. Os avisos continuam aparecendo só aqui no site.");
  };

  const testar = async () => {
    setOcupado("testar");
    setOk(null);
    const r = await fetch(`${url}/testar`, { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setOcupado(null);
    await carregar();
    if (!r?.ok) setErro(d?.error ?? "Não foi possível mandar o teste.");
    else setOk(`Aviso de teste enviado em #${mapaCanais.get(cfg?.channelId ?? "") ?? "canal de avisos"}.`);
  };

  const mais = async () => {
    if (!proxima) return;
    setOcupado("mais");
    const r = await fetch(`${url}?before=${proxima}`, { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setOcupado(null);
    if (!r?.ok) return setErro(d?.error ?? "Não foi possível carregar mais avisos.");
    setLista((x) => [...x, ...d.notices]);
    setProxima(d.next);
  };

  if (!cfg)
    return erro ? (
      <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
      </p>
    ) : (
      <p className="flex items-center gap-2 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…
      </p>
    );

  return (
    <div className="space-y-10">
      <section className="max-w-2xl space-y-6">
        {ok && (
          <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-4 py-3 text-sm text-mist">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden />
            <span className="flex-1">{ok}</span>
            <button type="button" aria-label="Fechar aviso" onClick={() => setOk(null)} className="text-fog hover:text-mist">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </p>
        )}
        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
          </p>
        )}

        <label className="flex items-center gap-3 text-sm text-mist">
          <input type="checkbox" className="h-4 w-4 accent-lime" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Mandar os avisos num canal do Discord
        </label>

        <div className={cn("grid gap-4 sm:grid-cols-2", !form.enabled && "opacity-50")}>
          <label className="block">
            <span className="text-sm font-medium text-mist">Canal de avisos</span>
            <span className="mt-0.5 block text-xs text-dim">De preferência um canal só da administração.</span>
            {canais ? (
              <select aria-label="Canal de avisos" disabled={!form.enabled} className="input mt-1.5" value={form.channelId ?? ""} onChange={(e) => setForm({ ...form, channelId: e.target.value || null })}>
                <option value="">Escolha um canal…</option>
                {canais.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input aria-label="Canal de avisos" disabled={!form.enabled} className="input mt-1.5 font-mono" inputMode="numeric" placeholder="ID do canal" value={form.channelId ?? ""} onChange={(e) => setForm({ ...form, channelId: e.target.value.replace(/\D/g, "") || null })} />
            )}
          </label>
          <label className="block">
            <span className="text-sm font-medium text-mist">Mencionar cargo</span>
            <span className="mt-0.5 block text-xs text-dim">Opcional: quem recebe o toque a cada aviso.</span>
            <select aria-label="Mencionar cargo" disabled={!form.enabled || !cargos} className="input mt-1.5" value={form.mentionRoleId ?? ""} onChange={(e) => setForm({ ...form, mentionRoleId: e.target.value || null })}>
              <option value="">Ninguém</option>
              {(cargos ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  @{c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="button" disabled={!mudou || ocupado !== null} onClick={() => void salvar()} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {ocupado === "salvar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
          </button>
          <button
            type="button"
            disabled={mudou || !cfg.channelId || !cfg.enabled || ocupado !== null}
            title={mudou ? "Salve antes de testar" : undefined}
            onClick={() => void testar()}
            className="btn btn-ghost min-h-11 px-6 disabled:opacity-40"
          >
            {ocupado === "testar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Mandar aviso de teste
          </button>
        </div>

        <p className="text-xs leading-relaxed text-dim">
          A MABEL avisa quando não consegue fazer algo: falta de permissão (logs, moderação, salas de voz, tickets, cargos por botões), canal apagado que estava em uso, boas-vindas, despedidas ou alertas que não foram enviados. O mesmo aviso só se repete depois de 1 hora. Mesmo sem canal, todos os avisos ficam no histórico abaixo.
        </p>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-mist">Últimos avisos</h2>
        {lista.length ? (
          <ul className="mt-3 divide-y divide-tide/60 border-y border-tide/60">
            {lista.map((n) => (
              <li key={n.id} className="py-3.5">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <AlertTriangle className="h-4 w-4 text-ember" aria-hidden />
                  <span className="font-medium text-mist">{n.title}</span>
                  <span className="rounded-full bg-night px-2 py-0.5 text-[11px] text-fog">{areas[n.area] ?? n.area}</span>
                  {!n.delivered && <span className="rounded-full bg-night px-2 py-0.5 text-[11px] text-dim">só no site</span>}
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-sm text-fog">
                  <Texto t={n.message} canais={mapaCanais} cargos={mapaCargos} />
                </p>
                <p className="mt-1 text-xs text-dim">{new Date(n.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded border border-dashed border-tide px-4 py-6 text-center text-sm text-fog">Nenhum aviso até agora. Tudo funcionando.</p>
        )}
        {proxima && (
          <button type="button" disabled={ocupado !== null} onClick={() => void mais()} className="btn btn-ghost mt-4 min-h-10 px-4 text-sm">
            {ocupado === "mais" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Carregar mais"}
          </button>
        )}
      </section>
    </div>
  );
}
