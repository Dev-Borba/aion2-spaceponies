"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Loader2, MessageSquareText, RotateCcw, Save } from "lucide-react";
import { AlertEmbedEditor, type AlertEmbed } from "@/components/dashboard/AlertEmbedEditor";
import { cn } from "@/lib/cn";

type Alert = { eventId: string; name: string; configured: boolean; enabled: boolean; channelId: string | null; roleId: string | null; leadMinutes: number; updatedAt: string | null };
type Resources = { available: true; channels: { id: string; name: string }[]; roles: { id: string; name: string; color: number }[] } | { available: false; reason: string };
type RowState = { kind: "idle" | "saving" | "ok" | "error"; msg?: string };

const same = (a: Alert, b: Alert) => a.enabled === b.enabled && a.channelId === b.channelId && a.roleId === b.roleId && a.leadMinutes === b.leadMinutes;

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full p-0 transition-colors", checked ? "bg-lime" : "bg-tide")}>
      <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", checked ? "translate-x-5" : "translate-x-0")} />
    </button>
  );
}

function IdPicker({ value, onChange, options, placeholder, label, prefix }: { value: string | null; onChange: (v: string | null) => void; options?: { id: string; name: string }[]; placeholder: string; label: string; prefix: string }) {
  if (options)
    return (
      <select className="input" aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">— {placeholder} —</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {prefix}
            {o.name}
          </option>
        ))}
      </select>
    );
  return <input className="input font-mono" inputMode="numeric" aria-label={label} placeholder={`ID — ${placeholder}`} value={value ?? ""} onChange={(e) => onChange(e.target.value.replace(/\D/g, "") || null)} />;
}

/** Alertas da MABEL no Discord — grava na mesma tabela que o bot lê (shugo_alert_settings). */
export function AlertSettingsForm({ guildId }: { guildId: string }) {
  const [saved, setSaved] = useState<Alert[] | null>(null);
  const [draft, setDraft] = useState<Alert[] | null>(null);
  const [res, setRes] = useState<Resources | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [embeds, setEmbeds] = useState<{ list: AlertEmbed[]; names: Record<string, string> } | { error: string } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([fetch(`/api/dashboard/guilds/${guildId}/alerts`).then((r) => r.json()), fetch(`/api/dashboard/guilds/${guildId}/resources`).then((r) => r.json())])
      .then(([a, r]) => {
        if (!alive) return;
        if (a.error) setError(a.error);
        else {
          setSaved(a.alerts);
          setDraft(a.alerts);
        }
        setRes(r);
      })
      .catch(() => alive && setError("Falha ao carregar os alertas."));
    fetch(`/api/dashboard/guilds/${guildId}/alerts/embeds`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!alive) return;
        setEmbeds(r.ok ? { list: d.embeds, names: d.eventNames } : { error: d.error ?? "Não foi possível carregar as mensagens." });
      })
      .catch(() => alive && setEmbeds({ error: "Não foi possível carregar as mensagens." }));
    return () => {
      alive = false;
    };
  }, [guildId]);

  if (error) return <p role="alert" className="rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>;
  if (!draft || !saved) return <p className="flex items-center gap-2 text-sm text-fog"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando alertas…</p>;

  const patch = (id: string, p: Partial<Alert>) => setDraft((d) => d!.map((a) => (a.eventId === id ? { ...a, ...p } : a)));
  const send = async (a: Alert, method: "PUT" | "DELETE") => {
    setRows((r) => ({ ...r, [a.eventId]: { kind: "saving" } }));
    try {
      const url = `/api/dashboard/guilds/${guildId}/alerts${method === "DELETE" ? `?eventId=${a.eventId}` : ""}`;
      const body = method === "PUT" ? JSON.stringify({ eventId: a.eventId, enabled: a.enabled, channelId: a.channelId, roleId: a.roleId, leadMinutes: a.leadMinutes }) : undefined;
      const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "Não foi possível salvar");
      const fresh: Alert = data.alerts.find((x: Alert) => x.eventId === a.eventId);
      setSaved((s) => s!.map((x) => (x.eventId === a.eventId ? fresh : x)));
      setDraft((d) => d!.map((x) => (x.eventId === a.eventId ? fresh : x)));
      setRows((r) => ({ ...r, [a.eventId]: { kind: "ok", msg: method === "DELETE" ? "Voltou ao padrão" : "Salvo — o bot já usa" } }));
    } catch (e) {
      setRows((r) => ({ ...r, [a.eventId]: { kind: "error", msg: e instanceof Error ? e.message : "Erro" } }));
    }
  };

  const channels = res?.available ? res.channels : undefined;
  const roles = res?.available ? res.roles : undefined;
  return (
    <div className="space-y-6">
      {res && !res.available && (
        <p className="rounded border border-antenna/40 bg-antenna/10 px-4 py-3 text-sm text-mist">
          Não foi possível listar canais e cargos ({res.reason}). Informe os IDs manualmente.
        </p>
      )}
      {embeds && "error" in embeds && <p className="rounded border border-antenna/40 bg-antenna/10 px-4 py-3 text-sm text-mist">{embeds.error}</p>}
      <ul className="divide-y divide-tide/60 border-y border-tide/60">
        {draft.map((a) => {
          const original = saved.find((s) => s.eventId === a.eventId)!;
          const dirty = !same(a, original);
          const st = rows[a.eventId] ?? { kind: "idle" };
          const embed = embeds && "list" in embeds ? embeds.list.find((e) => e.eventId === a.eventId) : undefined;
          const editando = aberto === a.eventId;
          return (
            <li key={a.eventId} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 py-5">
              <div className="flex items-center gap-3">
                <Toggle checked={a.enabled} onChange={(v) => patch(a.eventId, { enabled: v })} label={`Ativar alerta de ${a.name}`} />
                <div>
                  <p className="font-medium text-mist">{a.name}</p>
                  <p className="text-xs text-dim">
                    {a.configured ? (original.enabled ? "Ativo no Discord" : "Pausado") : "Nunca configurado"}
                    {embed?.template.enabled && <span className="text-lime"> · mensagem personalizada</span>}
                  </p>
                </div>
              </div>
              <div className="order-last col-span-2 grid gap-3 sm:grid-cols-[1fr_1fr_7rem]">
                <IdPicker label={`Canal de ${a.name}`} placeholder="canal" prefix="#" options={channels} value={a.channelId} onChange={(v) => patch(a.eventId, { channelId: v })} />
                <IdPicker label={`Cargo de ${a.name}`} placeholder="sem menção" prefix="@" options={roles} value={a.roleId} onChange={(v) => patch(a.eventId, { roleId: v })} />
                <label className="relative block">
                  <span className="sr-only">Antecedência de {a.name} em minutos</span>
                  <input className="input pr-10" type="number" min={0} max={120} value={a.leadMinutes} onChange={(e) => patch(a.eventId, { leadMinutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-dim">min</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {st.kind !== "idle" && st.kind !== "saving" && (
                  <span role="status" className={cn("flex items-center gap-1 text-xs", st.kind === "ok" ? "text-lime" : "text-danger")}>
                    {st.kind === "ok" ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <AlertCircle className="h-3.5 w-3.5" aria-hidden />}
                    {st.msg}
                  </span>
                )}
                {a.configured && (
                  <button type="button" title="Apagar configuração (volta ao padrão: pausado)" aria-label={`Apagar configuração de ${a.name}`} onClick={() => send(a, "DELETE")} className="flex h-9 w-9 items-center justify-center rounded text-dim hover:bg-night hover:text-mist">
                    <RotateCcw className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <button type="button" aria-expanded={editando} disabled={!embed} onClick={() => setAberto(editando ? null : a.eventId)} className={cn("btn btn-ghost min-h-9 px-3 text-sm disabled:opacity-40", editando && "border-lime text-lime")}>
                  <MessageSquareText className="h-4 w-4" aria-hidden /> Mensagem <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", editando && "rotate-180")} aria-hidden />
                </button>
                <button type="button" disabled={!dirty || st.kind === "saving"} onClick={() => send(a, "PUT")} className="btn btn-primary min-h-9 px-4 text-sm disabled:opacity-40">
                  {st.kind === "saving" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Salvar
                </button>
              </div>
              {editando && embed && embeds && "list" in embeds && (
                <div className="order-last col-span-2">
                  <AlertEmbedEditor
                    guildId={guildId}
                    eventName={embeds.names[a.eventId] ?? a.name}
                    saved={embed}
                    leadMinutes={a.leadMinutes}
                    onSaved={(e) => setEmbeds((x) => (x && "list" in x ? { ...x, list: x.list.map((y) => (y.eventId === e.eventId ? e : y)) } : x))}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        Antecedência de 0 a 120 minutos. Para ativar, escolha um canal. O cargo é opcional — sem cargo, o alerta sai sem menção. As mudanças valem na hora para o bot e ficam registradas no histórico de auditoria.
      </p>
    </div>
  );
}
