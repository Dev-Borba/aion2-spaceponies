"use client";

/* eslint-disable @next/next/no-img-element -- avatar local da MABEL na prévia */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, CornerUpLeft, FlaskConical, Loader2, MessageSquareReply, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Settings = {
  name: string;
  enabled: boolean;
  triggerText: string;
  matchType: "exact" | "contains";
  caseSensitive: boolean;
  channelId: string | null;
  responseContent: string;
  replyToMessage: boolean;
  cooldownSeconds: number;
};
type Resposta = Settings & { id: string; revision: number; updatedAt: string };
type Canal = { id: string; name: string };

const novo = (): Settings => ({ name: "", enabled: true, triggerText: "", matchType: "exact", caseSensitive: false, channelId: null, responseContent: "", replyToMessage: false, cooldownSeconds: 30 });
const settingsDe = (r: Resposta): Settings => ({ name: r.name, enabled: r.enabled, triggerText: r.triggerText, matchType: r.matchType, caseSensitive: r.caseSensitive, channelId: r.channelId, responseContent: r.responseContent, replyToMessage: r.replyToMessage, cooldownSeconds: r.cooldownSeconds });

/** Mesma comparação do bot (auto-response-runtime.js → matchesAutoResponse). */
const normaliza = (t: string, cs: boolean) => {
  const v = t.replace(/\r\n?/g, "\n").trim();
  return cs ? v : v.toLocaleLowerCase("pt-BR");
};
const combina = (r: Settings, texto: string) => {
  const g = normaliza(r.triggerText, r.caseSensitive);
  if (!g) return false;
  const t = normaliza(texto, r.caseSensitive);
  return r.matchType === "exact" ? t === g : t.includes(g);
};
const sem = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

const tempo = (s: number) => {
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round((s / 60) * 10) / 10} min`.replace(".", ",");
  return `${Math.round((s / 3600) * 10) / 10} h`.replace(".", ",");
};
const intervalos = [
  [5, "5 s"],
  [30, "30 s"],
  [60, "1 min"],
  [300, "5 min"],
  [3600, "1 h"],
  [86400, "1 dia"],
] as const;

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full p-0 transition-colors disabled:opacity-50", checked ? "bg-lime" : "bg-tide")}>
      <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", checked ? "translate-x-5" : "translate-x-0")} />
    </button>
  );
}

function Campo({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-mist">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-dim">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

/* ───────── Prévia no estilo do Discord ───────── */

function Previa({ s, exemplo }: { s: Settings; exemplo: string }) {
  return (
    <div className="space-y-4 rounded bg-[#313338] p-4 text-[15px] text-[#dbdee1]">
      <div className="flex gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#5865F2] text-sm font-semibold text-white" aria-hidden>
          M
        </span>
        <div className="min-w-0">
          <p>
            <span className="font-medium text-white">Membro</span>
            <span className="ml-2 text-xs text-[#949ba4]">hoje</span>
          </p>
          <p className="whitespace-pre-wrap break-words">{exemplo || "…"}</p>
        </div>
      </div>
      <div>
        {s.replyToMessage && (
          <p className="mb-1 ml-5 flex items-center gap-1.5 text-xs text-[#949ba4]">
            <CornerUpLeft className="h-3.5 w-3.5" aria-hidden /> <span className="font-medium text-[#b5bac1]">@Membro</span> <span className="truncate">{exemplo || "…"}</span>
          </p>
        )}
        <div className="flex gap-3">
          <img src="/media/images/mabel-600.webp" alt="" className="h-10 w-10 shrink-0 rounded-full bg-[#1e1f22] object-cover object-top" />
          <div className="min-w-0">
            <p>
              <span className="font-medium text-white">MABEL</span>
              <span className="ml-1.5 rounded-[3px] bg-[#5865F2] px-1 text-[10px] font-semibold text-white">APP</span>
              <span className="ml-2 text-xs text-[#949ba4]">hoje</span>
            </p>
            <p className="whitespace-pre-wrap break-words">{s.responseContent.trim() || <span className="text-[#949ba4]">O texto da resposta aparece aqui.</span>}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────── Editor ───────── */

function Editor({ inicial, canais, onCancel, onSave }: { inicial: Settings; canais: Canal[] | null; onCancel: () => void; onSave: (s: Settings) => Promise<string | null> }) {
  const [s, setS] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const exemplo = s.triggerText.trim() ? (s.matchType === "exact" ? s.triggerText.trim() : `alguém sabe ${s.triggerText.trim()}?`) : "";

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro(await onSave(s));
    setSalvando(false);
  };

  return (
    <form onSubmit={enviar} className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0 space-y-5">
        <Campo label="Nome" hint="Só para a administração se achar na lista.">
          <input className="input" required maxLength={100} placeholder="Ex.: Link do site" value={s.name} onChange={(e) => set("name", e.target.value)} />
        </Campo>
        <Campo label="Gatilho" hint="A palavra ou frase que faz a MABEL responder.">
          <input className="input" required maxLength={200} placeholder="Ex.: !site" value={s.triggerText} onChange={(e) => set("triggerText", e.target.value)} />
        </Campo>
        <fieldset>
          <legend className="text-sm font-medium text-mist">Quando responder</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["exact", "Mensagem igual ao gatilho", "A mensagem inteira precisa ser o gatilho."],
                ["contains", "Mensagem contém o gatilho", "Basta o gatilho aparecer no meio do texto."],
              ] as const
            ).map(([v, t, d]) => (
              <label key={v} className={cn("flex cursor-pointer items-start gap-3 rounded border p-3", s.matchType === v ? "border-lime/70 bg-lime/5" : "border-tide/60 hover:border-tide")}>
                <input type="radio" name="matchType" className="mt-1 accent-lime" checked={s.matchType === v} onChange={() => set("matchType", v)} />
                <span>
                  <span className="block text-sm text-mist">{t}</span>
                  <span className="block text-xs text-dim">{d}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm text-fog">
          <input type="checkbox" className="accent-lime" checked={s.caseSensitive} onChange={(e) => set("caseSensitive", e.target.checked)} /> Diferenciar maiúsculas de minúsculas
        </label>
        <Campo label="Canal" hint="Onde o gatilho vale.">
          {canais ? (
            <select className="input" value={s.channelId ?? ""} onChange={(e) => set("channelId", e.target.value || null)}>
              <option value="">Todos os canais</option>
              {canais.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          ) : (
            <input className="input font-mono" inputMode="numeric" placeholder="ID do canal (vazio = todos)" value={s.channelId ?? ""} onChange={(e) => set("channelId", e.target.value.replace(/\D/g, "") || null)} />
          )}
        </Campo>
        <Campo label="Resposta" hint={`O que a MABEL vai escrever. ${s.responseContent.length}/2000`}>
          <textarea className="input min-h-32 py-2" required maxLength={2000} value={s.responseContent} onChange={(e) => set("responseContent", e.target.value)} />
        </Campo>
        <label className="flex items-center gap-2 text-sm text-fog">
          <input type="checkbox" className="accent-lime" checked={s.replyToMessage} onChange={(e) => set("replyToMessage", e.target.checked)} /> Responder em cima da mensagem da pessoa
        </label>
        <div>
          <p className="text-sm font-medium text-mist">Intervalo por pessoa</p>
          <p className="mt-0.5 text-xs text-dim">Depois de responder alguém, a MABEL espera esse tempo antes de responder essa mesma pessoa de novo com esta resposta. De 5 segundos a 1 dia.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {intervalos.map(([v, t]) => (
              <button key={v} type="button" aria-pressed={s.cooldownSeconds === v} onClick={() => set("cooldownSeconds", v)} className={cn("min-h-9 rounded border px-3 text-sm", s.cooldownSeconds === v ? "border-lime text-lime" : "border-tide/60 text-fog hover:text-mist")}>
                {t}
              </button>
            ))}
            <label className="relative">
              <span className="sr-only">Intervalo em segundos</span>
              <input className="input w-32 pr-8" type="number" min={5} max={86400} value={s.cooldownSeconds} onChange={(e) => set("cooldownSeconds", Math.trunc(Number(e.target.value)) || 5)} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-dim">s</span>
            </label>
          </div>
        </div>
        <label className="flex items-center gap-3">
          <Toggle checked={s.enabled} onChange={(v) => set("enabled", v)} label="Resposta ligada" />
          <span className="text-sm text-fog">{s.enabled ? "Ligada: vale assim que salvar" : "Desligada: fica guardada sem responder"}</span>
        </label>

        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="submit" disabled={salvando} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar resposta
          </button>
          <button type="button" disabled={salvando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
            Cancelar
          </button>
        </div>
      </div>
      <aside className="xl:sticky xl:top-6 xl:self-start">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">Prévia</p>
        <p className="mb-3 text-sm text-fog">Um exemplo de mensagem que aciona esta resposta.</p>
        <Previa s={s} exemplo={exemplo} />
      </aside>
    </form>
  );
}

/* ───────── Tela principal ───────── */

export function AutoResponsesManager({ guildId }: { guildId: string }) {
  const [lista, setLista] = useState<Resposta[] | null>(null);
  const [canais, setCanais] = useState<Canal[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Resposta | "nova" | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "ligadas" | "desligadas">("todas");
  const [excluir, setExcluir] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [teste, setTeste] = useState("");
  const [testeCanal, setTesteCanal] = useState("");

  const base = `/api/dashboard/guilds/${guildId}/auto-responses`;
  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar as respostas.");
      setLista(d.responses);
      setCanais(d.channels);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as respostas.");
    }
  }, [base]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const nomeCanal = useMemo(() => new Map((canais ?? []).map((c) => [c.id, c.name])), [canais]);
  const filtradas = useMemo(() => {
    const termos = sem(busca).split(/\s+/).filter(Boolean);
    return (lista ?? []).filter((r) => (filtro === "todas" || (filtro === "ligadas") === r.enabled) && termos.every((t) => sem(`${r.name} ${r.triggerText} ${r.responseContent}`).includes(t)));
  }, [lista, busca, filtro]);
  // O bot responde uma vez por mensagem, com a regra mais recente que combinar (lista já vem da mais nova para a mais antiga).
  const acionada = useMemo(() => (teste.trim() ? (lista ?? []).find((r) => r.enabled && (r.channelId === null || !testeCanal || r.channelId === testeCanal) && combina(r, teste)) : undefined), [lista, teste, testeCanal]);

  const salvar = async (s: Settings): Promise<string | null> => {
    const atual = editando && editando !== "nova" ? editando : null;
    const r = await fetch(atual ? `${base}/${atual.id}` : base, {
      method: atual ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(atual ? { expectedRevision: atual.revision, settings: s } : s),
    }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.status === 409) {
      void carregar();
      return "Outra pessoa alterou esta resposta enquanto você editava. Cancele e abra de novo para ver a versão atual.";
    }
    if (!r?.ok) return d?.error ?? "Não foi possível salvar.";
    setEditando(null);
    setAviso(atual ? `“${d.response.name}” foi atualizada.` : `“${d.response.name}” foi criada${d.response.enabled ? " e já está valendo" : ""}.`);
    await carregar();
    return null;
  };

  const alternar = async (r: Resposta, enabled: boolean) => {
    setOcupado(r.id);
    const resp = await fetch(`${base}/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: r.revision, settings: { ...settingsDe(r), enabled } }) }).catch(() => null);
    const d = await resp?.json().catch(() => ({}));
    if (!resp?.ok) {
      setErro(d?.error ?? "Não foi possível alterar.");
      if (resp?.status === 409) void carregar();
    } else setLista((l) => l!.map((x) => (x.id === r.id ? d.response : x)));
    setOcupado(null);
  };

  const apagar = async (r: Resposta) => {
    setOcupado(r.id);
    const resp = await fetch(`${base}/${r.id}?revision=${r.revision}`, { method: "DELETE" }).catch(() => null);
    const d = await resp?.json().catch(() => ({}));
    if (!resp?.ok) {
      setErro(d?.error ?? "Não foi possível excluir.");
      if (resp?.status === 409) void carregar();
    } else {
      setAviso(`“${r.name}” foi excluída.`);
      setLista((l) => l!.filter((x) => x.id !== r.id));
    }
    setExcluir(null);
    setOcupado(null);
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando === "nova" ? "Nova resposta automática" : `Editar “${editando.name}”`}</h2>
        <Editor inicial={editando === "nova" ? novo() : settingsDe(editando)} canais={canais} onCancel={() => setEditando(null)} onSave={salvar} />
      </div>
    );

  return (
    <div className="space-y-8">
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-4 py-3 text-sm text-mist">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden />
          <span className="flex-1">{aviso}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="text-fog hover:text-mist">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </p>
      )}
      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
          <span className="flex-1">{erro}</span>
          <button type="button" onClick={() => void carregar()} className="text-lime underline-offset-2 hover:underline">
            Recarregar
          </button>
        </p>
      )}

      <section aria-labelledby="ar-teste" className="rounded border border-tide/60 bg-night/40 p-4">
        <h2 id="ar-teste" className="flex items-center gap-2 text-sm font-semibold text-mist">
          <FlaskConical className="h-4 w-4 text-lime" aria-hidden /> Testar uma mensagem
        </h2>
        <p className="mt-0.5 text-xs text-dim">Escreva como um membro escreveria e veja qual resposta a MABEL daria. Nada é enviado ao Discord.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_14rem]">
          <input className="input" placeholder="Ex.: qual o site da legião?" value={teste} onChange={(e) => setTeste(e.target.value)} />
          {canais && (
            <select className="input" aria-label="Canal do teste" value={testeCanal} onChange={(e) => setTesteCanal(e.target.value)}>
              <option value="">Qualquer canal</option>
              {canais.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {teste.trim() && (
          <p className="mt-3 text-sm" role="status">
            {acionada ? (
              <>
                <span className="text-lime">Responde com “{acionada.name}”:</span> <span className="whitespace-pre-wrap text-fog">{acionada.responseContent}</span>
              </>
            ) : (
              <span className="text-dim">Nenhuma resposta ligada combina com essa mensagem.</span>
            )}
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">Buscar respostas</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input className="input pl-9" type="search" placeholder="Buscar por nome, gatilho ou texto…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div role="group" aria-label="Filtrar" className="flex rounded border border-tide p-0.5">
          {(["todas", "ligadas", "desligadas"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={cn("min-h-9 rounded-[3px] px-3 text-sm capitalize", filtro === f ? "bg-tide text-mist" : "text-fog hover:text-mist")}>
              {f}
            </button>
          ))}
        </div>
        <button type="button" disabled={!lista} onClick={() => { setAviso(null); setEditando("nova"); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Nova resposta
        </button>
      </div>

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando respostas…
          </p>
        )
      ) : filtradas.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {filtradas.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
              <Toggle checked={r.enabled} disabled={ocupado === r.id} onChange={(v) => void alternar(r, v)} label={`${r.enabled ? "Desligar" : "Ligar"} ${r.name}`} />
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium text-mist">{r.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-dim">
                  <code className="rounded bg-night px-1.5 py-0.5 text-fog">{r.triggerText}</code>
                  <span>{r.matchType === "exact" ? "mensagem igual" : "mensagem contém"}</span>
                  <span>· {r.channelId ? `#${nomeCanal.get(r.channelId) ?? "canal removido"}` : "todos os canais"}</span>
                  <span>· a cada {tempo(r.cooldownSeconds)} por pessoa</span>
                  {r.replyToMessage && (
                    <span className="flex items-center gap-1">
                      · <MessageSquareReply className="h-3 w-3" aria-hidden /> responde em cima
                    </span>
                  )}
                </p>
                <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap text-sm text-fog">{r.responseContent}</p>
              </div>
              <div className="flex items-center gap-1">
                {excluir === r.id ? (
                  <>
                    <span className="mr-1 text-xs text-danger">Excluir de vez?</span>
                    <button type="button" disabled={ocupado === r.id} onClick={() => void apagar(r)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                      Excluir
                    </button>
                    <button type="button" onClick={() => setExcluir(null)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night">
                      Cancelar
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" aria-label={`Editar ${r.name}`} onClick={() => { setAviso(null); setEditando(r); }} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" aria-label={`Excluir ${r.name}`} onClick={() => setExcluir(r.id)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">
          {lista.length ? "Nenhuma resposta corresponde à busca." : "Nenhuma resposta automática ainda. Use “Nova resposta” para criar a primeira."}
        </p>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">A MABEL responde uma vez por mensagem. Se mais de uma resposta combinar, vale a mais recente. As mudanças valem na hora e ficam registradas no histórico, com quem fez.</p>
    </div>
  );
}
