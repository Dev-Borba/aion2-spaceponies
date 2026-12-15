"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Send, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Cfg = { enabled: boolean; channelId: string | null; revision: number; lastPostedAt: string | null; lastError: string | null };
type Subida = { nome: string; classe: string; servidor: string; ganho: number; cp: number };
type Item = { id: string; name: string };

const nf = new Intl.NumberFormat("pt-BR");
const POSICAO = ["🥇", "🥈", "🥉", "4º", "5º"];
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function WeeklyRankingManager({ guildId }: { guildId: string }) {
  const url = `/api/dashboard/guilds/${guildId}/ranking`;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [form, setForm] = useState<{ enabled: boolean; channelId: string | null }>({ enabled: false, channelId: null });
  const [canais, setCanais] = useState<Item[] | null>(null);
  const [previa, setPrevia] = useState<Subida[]>([]);
  const [proximo, setProximo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"salvar" | "postar" | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar o ranking semanal.");
      setCfg(d.settings);
      setForm({ enabled: d.settings.enabled, channelId: d.settings.channelId });
      setCanais(d.channels);
      setPrevia(d.preview);
      setProximo(d.nextPostAt);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar o ranking semanal.");
    }
  }, [url]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const mapaCanais = new Map((canais ?? []).map((c) => [c.id, c.name]));
  const mudou = cfg !== null && (cfg.enabled !== form.enabled || cfg.channelId !== form.channelId);
  const nomeCanal = (id: string | null) => `#${mapaCanais.get(id ?? "") ?? "canal"}`;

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
    setOk(
      form.enabled
        ? `Salvo. O primeiro ranking sai ${proximo ? quando(proximo) : "no próximo domingo às 20h"} em ${nomeCanal(form.channelId)}. Use “Postar agora” para ver como fica.`
        : "Salvo. O ranking semanal está desligado.",
    );
  };

  const postar = async () => {
    setOcupado("postar");
    setOk(null);
    const r = await fetch(`${url}/postar`, { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setOcupado(null);
    if (!r?.ok) return setErro(d?.error ?? "Não foi possível postar agora.");
    setErro(null);
    setOk(`Prévia postada em ${nomeCanal(cfg?.channelId ?? null)}. Ela não conta como o ranking da semana.`);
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
          <input type="checkbox" className="h-4 w-4 accent-lime" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Postar o ranking toda semana
        </label>

        <label className={cn("block max-w-sm", !form.enabled && "opacity-50")}>
          <span className="text-sm font-medium text-mist">Canal do ranking</span>
          <span className="mt-0.5 block text-xs text-dim">Onde a legião vai ver o resultado.</span>
          {canais ? (
            <select aria-label="Canal do ranking" disabled={!form.enabled} className="input mt-1.5" value={form.channelId ?? ""} onChange={(e) => setForm({ ...form, channelId: e.target.value || null })}>
              <option value="">Escolha um canal…</option>
              {canais.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          ) : (
            <input aria-label="Canal do ranking" disabled={!form.enabled} className="input mt-1.5 font-mono" inputMode="numeric" placeholder="ID do canal" value={form.channelId ?? ""} onChange={(e) => setForm({ ...form, channelId: e.target.value.replace(/\D/g, "") || null })} />
          )}
        </label>

        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-dim">Próximo ranking</dt>
          <dd className="text-fog">{cfg.enabled && proximo ? quando(proximo) : "desligado"}</dd>
          <dt className="text-dim">Último postado</dt>
          <dd className="text-fog">{cfg.lastPostedAt ? quando(cfg.lastPostedAt) : "nenhum ainda"}</dd>
        </dl>

        {cfg.lastError && (
          <p role="alert" className="flex items-start gap-2 rounded border border-ember/40 bg-ember/10 px-4 py-3 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ember" aria-hidden /> Da última vez não deu para postar: {cfg.lastError}
          </p>
        )}

        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="button" disabled={!mudou || ocupado !== null} onClick={() => void salvar()} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {ocupado === "salvar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
          </button>
          <button
            type="button"
            disabled={mudou || !cfg.channelId || !cfg.enabled || ocupado !== null}
            title={mudou ? "Salve antes de postar" : undefined}
            onClick={() => void postar()}
            className="btn btn-ghost min-h-11 px-6 disabled:opacity-40"
          >
            {ocupado === "postar" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Postar agora
          </button>
        </div>

        <p className="text-xs leading-relaxed text-dim">
          Entram os 5 personagens que mais ganharam combat power nos últimos 7 dias, a mesma variação do Ranking da legião. Só contam personagens com “Mostrar no ranking” ligado e
          conferidos no jogo. O usuário do Discord nunca aparece. Na hora antes do post, a MABEL confere de novo os personagens que estão desatualizados.
        </p>
      </section>

      <section className="max-w-2xl">
        <h2 className="text-sm font-semibold text-mist">Se fosse postado agora</h2>
        <div className="mt-3 rounded border-l-4 border-[#f1c40f] bg-night px-4 py-3.5">
          <p className="font-semibold text-mist">📈 Quem mais subiu na semana</p>
          {previa.length ? (
            <ol className="mt-3 space-y-3 text-sm">
              {previa.map((s, i) => (
                <li key={`${s.nome}-${s.servidor}`}>
                  <p className="text-mist">
                    {POSICAO[i]} <strong>{s.nome}</strong> <span className="text-fog">· {s.classe} · {s.servidor}</span>
                  </p>
                  <p className="text-fog">
                    <span className="text-lime">▲ +{nf.format(s.ganho)}</span> de combat power · agora {nf.format(s.cp)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-fog">Ninguém da SpacePonies subiu de combat power nos últimos 7 dias.</p>
          )}
        </div>
      </section>
    </div>
  );
}
