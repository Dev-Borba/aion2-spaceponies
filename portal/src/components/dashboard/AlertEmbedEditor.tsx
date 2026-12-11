"use client";

/* eslint-disable @next/next/no-img-element -- prévia com imagens de links informados pela administração */
import { useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type Field = { name: string; value: string; inline: boolean };
export type AlertEmbedTemplate = {
  enabled: boolean;
  color: string;
  title: string;
  description: string;
  authorName: string;
  footerText: string;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  fields: Field[];
  showTimestamp: boolean;
};
export type AlertEmbed = { eventId: string; template: AlertEmbedTemplate; revision: number; updatedAt: string | null };

/** Mesmo padrão do bot (shugo-embed-templates.js → createDefaultShugoEmbedTemplate). */
const padrao = (): AlertEmbedTemplate => ({
  enabled: false,
  color: "#006400",
  title: "{evento}",
  description: "🔔 Prepare-se! {evento} começa {tempo_relativo}.",
  authorName: "Mabel • AION 2",
  footerText: "Cronograma previsto • Não confirma o evento ao vivo",
  thumbnailUrl: null,
  imageUrl: null,
  fields: [],
  showTimestamp: true,
});

const variaveis = [
  ["{evento}", "nome do evento"],
  ["{horario}", "data e hora do início"],
  ["{tempo_relativo}", "“em 10 minutos”"],
  ["{antecedencia}", "minutos de antecedência"],
  ["{regiao}", "América do Sul (SA)"],
  ["{duracao}", "duração do evento"],
] as const;

const httpsOk = (u: string | null) => {
  if (!u) return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};
const igual = (a: AlertEmbedTemplate, b: AlertEmbedTemplate) => JSON.stringify(a) === JSON.stringify(b);

function Campo({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-mist">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-dim">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function Previa({ t, vars }: { t: AlertEmbedTemplate; vars: Record<string, string> }) {
  const fmt = (s: string) => s.replace(/\{([a-z_]+)\}/g, (m, k: string) => vars[k] ?? m);
  return (
    <div className="rounded bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <img src="/media/images/mabel-600.webp" alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#1e1f22] object-cover object-top" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px]">
            <span className="font-medium text-white">MABEL</span>
            <span className="ml-1.5 rounded-[3px] bg-[#5865F2] px-1 text-[10px] font-semibold text-white">APP</span>
            <span className="ml-2 text-xs text-[#949ba4]">hoje</span>
          </p>
          <div className="mt-2 grid max-w-[432px] grid-cols-[1fr_auto] gap-x-4 rounded-[4px] border-l-4 bg-[#2b2d31] py-2 pl-3 pr-4" style={{ borderLeftColor: t.color }}>
            <div className="min-w-0 space-y-2">
              {t.authorName && <p className="text-sm font-semibold text-white">{fmt(t.authorName)}</p>}
              <p className="font-semibold text-white">{fmt(t.title) || "Título"}</p>
              {t.description && <p className="whitespace-pre-wrap break-words text-sm">{fmt(t.description)}</p>}
              {t.fields.length > 0 && (
                <div className="grid grid-cols-3 gap-x-4 gap-y-2">
                  {t.fields.map((f, i) => (
                    <div key={i} className={f.inline ? "col-span-1" : "col-span-3"}>
                      <p className="text-sm font-semibold text-white">{fmt(f.name) || "Nome do campo"}</p>
                      <p className="whitespace-pre-wrap break-words text-sm">{fmt(f.value) || "Texto"}</p>
                    </div>
                  ))}
                </div>
              )}
              {httpsOk(t.imageUrl) && <img src={t.imageUrl!} alt="" referrerPolicy="no-referrer" className="max-h-64 rounded" />}
              {(t.footerText || t.showTimestamp) && <p className="text-xs text-[#b5bac1]">{[fmt(t.footerText), t.showTimestamp ? vars.__agora : ""].filter(Boolean).join(" • ")}</p>}
            </div>
            {httpsOk(t.thumbnailUrl) && <img src={t.thumbnailUrl!} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded object-cover" />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Editor da mensagem de um alerta. Grava em shugo_embed_templates, a tabela que o bot lê no envio. */
export function AlertEmbedEditor({ guildId, eventName, saved, leadMinutes, onSaved }: { guildId: string; eventName: string; saved: AlertEmbed; leadMinutes: number; onSaved: (e: AlertEmbed) => void }) {
  const [t, setT] = useState<AlertEmbedTemplate>(saved.template);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "ok" | "error"; msg?: string; conflito?: boolean }>({ kind: "idle" });
  const set = <K extends keyof AlertEmbedTemplate>(k: K, v: AlertEmbedTemplate[K]) => {
    setT((x) => ({ ...x, [k]: v }));
    if (status.kind !== "saving") setStatus({ kind: "idle" });
  };
  const setField = (i: number, p: Partial<Field>) => set("fields", t.fields.map((f, n) => (n === i ? { ...f, ...p } : f)));
  const mover = (i: number, d: number) => {
    const f = [...t.fields];
    [f[i], f[i + d]] = [f[i + d], f[i]];
    set("fields", f);
  };

  const inicio = new Date(Date.now() + leadMinutes * 60_000);
  const vars: Record<string, string> = {
    evento: eventName,
    horario: inicio.toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short" }),
    tempo_relativo: leadMinutes === 0 ? "agora" : `em ${leadMinutes} minutos`,
    antecedencia: String(leadMinutes),
    regiao: "América do Sul (SA)",
    duracao: "30 minutos",
    __agora: `Hoje às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
  };

  const dirty = !igual(t, saved.template);
  const salvar = async () => {
    setStatus({ kind: "saving" });
    try {
      const r = await fetch(`/api/dashboard/guilds/${guildId}/alerts/embeds`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: saved.eventId, expectedRevision: saved.revision, template: t }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatus({ kind: "error", msg: d.error ?? "Não foi possível salvar.", conflito: r.status === 409 });
        return;
      }
      setT(d.embed.template);
      onSaved(d.embed);
      setStatus({ kind: "ok", msg: d.embed.template.enabled ? "Salva. O próximo alerta já sai com ela." : "Salva. A MABEL segue usando a mensagem padrão." });
    } catch {
      setStatus({ kind: "error", msg: "Não foi possível salvar." });
    }
  };

  const texto = (k: "title" | "description" | "authorName" | "footerText", label: string, max: number, area = false, hint?: string) => (
    <Campo label={label} hint={hint}>
      {area ? (
        <textarea className="input min-h-24 py-2" maxLength={max} value={t[k]} onChange={(e) => set(k, e.target.value)} />
      ) : (
        <input className="input" maxLength={max} value={t[k]} onChange={(e) => set(k, e.target.value)} />
      )}
    </Campo>
  );
  const link = (k: "thumbnailUrl" | "imageUrl", label: string, hint: string) => (
    <Campo label={label} hint={hint}>
      <input className="input" type="url" inputMode="url" maxLength={2048} placeholder="https://…" value={t[k] ?? ""} onChange={(e) => set(k, e.target.value.trim() || null)} />
    </Campo>
  );

  return (
    <div className="grid gap-6 rounded border border-tide/60 bg-night/40 p-4 md:p-5 xl:grid-cols-[minmax(0,1fr)_440px]">
      <div className="min-w-0 space-y-5">
        <label className="flex items-start gap-3 rounded border border-tide/60 p-3">
          <input type="checkbox" className="mt-1 accent-lime" checked={t.enabled} onChange={(e) => set("enabled", e.target.checked)} />
          <span>
            <span className="block text-sm font-medium text-mist">Usar esta mensagem personalizada</span>
            <span className="block text-xs text-dim">Desmarcado, a MABEL manda a mensagem padrão dela. O que você editar aqui fica guardado do mesmo jeito.</span>
          </span>
        </label>

        <div className="flex items-center gap-3">
          <input type="color" aria-label="Cor da mensagem" value={t.color} onChange={(e) => set("color", e.target.value.toUpperCase())} className="h-10 w-14 cursor-pointer rounded border border-tide bg-transparent" />
          <div className="text-sm">
            <p className="font-medium text-mist">Cor da lateral</p>
            <p className="text-xs text-dim">
              <code>{t.color.toUpperCase()}</code>
              {t.color.toUpperCase() !== "#006400" && (
                <button type="button" onClick={() => set("color", "#006400")} className="ml-2 text-lime underline-offset-2 hover:underline">
                  voltar ao verde da MABEL
                </button>
              )}
            </p>
          </div>
        </div>
        {texto("authorName", "Autor", 256, false, "Linha pequena acima do título. Opcional.")}
        {texto("title", "Título", 256)}
        {texto("description", "Mensagem", 4096, true)}

        <div className="space-y-3">
          <p className="text-sm font-medium text-mist">Campos extras ({t.fields.length}/25)</p>
          {t.fields.map((f, i) => (
            <div key={i} className="space-y-3 rounded border border-tide/60 p-3">
              <Campo label={`Nome do campo ${i + 1}`}>
                <input className="input" maxLength={256} value={f.name} onChange={(e) => setField(i, { name: e.target.value })} />
              </Campo>
              <Campo label="Texto">
                <textarea className="input min-h-16 py-2" maxLength={1024} value={f.value} onChange={(e) => setField(i, { value: e.target.value })} />
              </Campo>
              <div className="flex flex-wrap items-center gap-2">
                <label className="mr-auto flex items-center gap-2 text-sm text-fog">
                  <input type="checkbox" className="accent-lime" checked={f.inline} onChange={(e) => setField(i, { inline: e.target.checked })} /> Lado a lado
                </label>
                <button type="button" aria-label="Subir campo" disabled={i === 0} onClick={() => mover(i, -1)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" aria-label="Descer campo" disabled={i === t.fields.length - 1} onClick={() => mover(i, 1)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" aria-label="Remover campo" onClick={() => set("fields", t.fields.filter((_, n) => n !== i))} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          ))}
          <button type="button" disabled={t.fields.length >= 25} onClick={() => set("fields", [...t.fields, { name: "", value: "", inline: false }])} className="btn btn-ghost min-h-9 px-4 text-sm disabled:opacity-40">
            <Plus className="h-4 w-4" aria-hidden /> Adicionar campo
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {link("thumbnailUrl", "Miniatura", "Link HTTPS de uma imagem pequena, à direita.")}
          {link("imageUrl", "Imagem grande", "Link HTTPS de uma imagem embaixo do texto.")}
        </div>
        {texto("footerText", "Rodapé", 2048)}
        <label className="flex items-center gap-2 text-sm text-fog">
          <input type="checkbox" className="accent-lime" checked={t.showTimestamp} onChange={(e) => set("showTimestamp", e.target.checked)} /> Mostrar a hora do envio no rodapé
        </label>

        <div className="text-xs leading-relaxed text-dim">
          <p className="mb-1 font-medium text-fog">Variáveis que a MABEL troca na hora do envio:</p>
          <ul className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
            {variaveis.map(([v, d]) => (
              <li key={v}>
                <code className="text-fog">{v}</code> — {d}
              </li>
            ))}
          </ul>
        </div>

        {status.kind === "error" && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
            <span>
              {status.msg}
              {status.conflito && (
                <button type="button" onClick={() => location.reload()} className="ml-2 text-lime underline-offset-2 hover:underline">
                  Recarregar
                </button>
              )}
            </span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!dirty || status.kind === "saving"} onClick={salvar} className="btn btn-primary min-h-10 px-5 text-sm disabled:opacity-40">
            {status.kind === "saving" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Salvar mensagem
          </button>
          <button type="button" disabled={igual(t, padrao())} onClick={() => {
              setT(padrao());
              setStatus({ kind: "idle" });
            }} className="btn btn-ghost min-h-10 px-4 text-sm disabled:opacity-40">
            <RotateCcw className="h-4 w-4" aria-hidden /> Voltar ao padrão
          </button>
          {status.kind === "ok" && (
            <span role="status" className="flex items-center gap-1 text-xs text-lime">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {status.msg}
            </span>
          )}
          {dirty && status.kind === "idle" && <span className="text-xs text-antenna">Alterações não salvas</span>}
        </div>
      </div>

      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Prévia</p>
        <p className={cn("mb-3 text-sm", t.enabled ? "text-fog" : "text-antenna")}>{t.enabled ? `Assim sai o alerta de ${eventName}.` : "Personalização desligada: hoje a MABEL manda a mensagem padrão, não esta."}</p>
        <Previa t={t} vars={vars} />
        <p className="mt-3 text-xs leading-relaxed text-dim">O horário é um exemplo, com {leadMinutes} minutos de antecedência. No Discord, cada pessoa vê o horário no próprio fuso.</p>
      </aside>
    </div>
  );
}
