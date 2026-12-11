"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { caseActions, caseStates, duracaoTexto, duracoes, ruleActions, ruleTypes, type CaseAction, type CaseState } from "@/lib/data/moderation-types";

type Regra = {
  name: string; ruleType: string; enabled: boolean; action: string; timeoutSeconds: number | null;
  messageLimit: number | null; windowSeconds: number | null; mentionLimit: number | null;
  exemptChannelIds: string[]; exemptRoleIds: string[];
};
type RegraSalva = Regra & { id: string; revision: number };
type Item = { id: string; name: string; color?: number };
type Caso = {
  id: string; targetUserId: string; action: CaseAction; reason: string; timeoutSeconds: number | null; state: CaseState; revision: number;
  createdBy: string; createdAt: string; revokedBy: string | null; revokedAt: string | null; revocationReason: string | null;
};

const rotuloTipo = new Map<string, string>(ruleTypes.map((t) => [t.ruleType, t.label]));
const rotuloAcao = new Map<string, string>(ruleActions.map((a) => [a.action, a.label]));

const nova = (): Regra => ({ name: "", ruleType: "invite_links", enabled: true, action: "delete", timeoutSeconds: null, messageLimit: null, windowSeconds: null, mentionLimit: null, exemptChannelIds: [], exemptRoleIds: [] });

/** Ajusta os campos que dependem do tipo e da ação (o bot recusa campos sobrando). */
function normalizar(r: Regra): Regra {
  return {
    ...r,
    messageLimit: r.ruleType === "message_spam" ? (r.messageLimit ?? 5) : null,
    windowSeconds: r.ruleType === "message_spam" ? (r.windowSeconds ?? 10) : null,
    mentionLimit: r.ruleType === "mention_spam" ? (r.mentionLimit ?? 5) : null,
    timeoutSeconds: r.action === "timeout" ? (r.timeoutSeconds ?? 600) : null,
  };
}

function resumo(r: Regra) {
  const det =
    r.ruleType === "message_spam" ? ` (${r.messageLimit} mensagens em ${r.windowSeconds} s)` : r.ruleType === "mention_spam" ? ` (${r.mentionLimit} menções ou mais)` : "";
  const acao = r.action === "timeout" ? `castigo de ${duracaoTexto(r.timeoutSeconds ?? 0)}` : (rotuloAcao.get(r.action) ?? r.action).toLowerCase();
  return `${rotuloTipo.get(r.ruleType) ?? r.ruleType}${det} → ${acao}`;
}

const Aviso = ({ tipo, children, onClose }: { tipo: "ok" | "erro"; children: React.ReactNode; onClose?: () => void }) => (
  <p role={tipo === "ok" ? "status" : "alert"} className={cn("flex items-start gap-2 rounded border px-4 py-3 text-sm text-mist", tipo === "ok" ? "border-lime/40 bg-lime/10" : "border-danger/40 bg-danger/10")}>
    {tipo === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />}
    <span className="flex-1">{children}</span>
    {onClose && (
      <button type="button" aria-label="Fechar aviso" onClick={onClose} className="text-fog hover:text-mist">
        <X className="h-4 w-4" aria-hidden />
      </button>
    )}
  </p>
);

/* ───────── Seletor de exceções ───────── */

function Escolher({ label, ajuda, opcoes, valor, onChange, prefixo }: { label: string; ajuda: string; opcoes: Item[] | null; valor: string[]; onChange: (v: string[]) => void; prefixo: string }) {
  const nome = new Map((opcoes ?? []).map((o) => [o.id, o.name]));
  return (
    <div>
      <span className="text-sm font-medium text-mist">{label}</span>
      <span className="mt-0.5 block text-xs text-dim">{ajuda}</span>
      {opcoes ? (
        <select
          aria-label={label}
          className="input mt-1.5"
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...valor, e.target.value]);
          }}
        >
          <option value="">Adicionar…</option>
          {opcoes
            .filter((o) => !valor.includes(o.id))
            .map((o) => (
              <option key={o.id} value={o.id}>
                {prefixo}
                {o.name}
              </option>
            ))}
        </select>
      ) : (
        <p className="mt-1.5 text-xs text-fog">Não consegui ler a lista do servidor agora. As exceções já salvas são mantidas.</p>
      )}
      {valor.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {valor.map((id) => (
            <li key={id} className="flex items-center gap-1 rounded-full border border-tide bg-night px-2.5 py-1 text-xs text-mist">
              {prefixo}
              {nome.get(id) ?? "removido"}
              <button type="button" aria-label={`Tirar ${nome.get(id) ?? id}`} onClick={() => onChange(valor.filter((x) => x !== id))} className="ml-0.5 text-fog hover:text-danger">
                <X className="h-3 w-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────── Editor de regra ───────── */

function Editor({ inicial, canais, cargos, onCancel, onSave }: { inicial: Regra; canais: Item[] | null; cargos: Item[] | null; onCancel: () => void; onSave: (r: Regra) => Promise<string | null> }) {
  const [r, setR] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const set = (p: Partial<Regra>) => setR((x) => normalizar({ ...x, ...p }));
  const num = (v: string) => (v === "" ? null : Number(v));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(await onSave(r));
        setSalvando(false);
      }}
      className="space-y-8"
    >
      <label className="block max-w-md">
        <span className="text-sm font-medium text-mist">Nome</span>
        <span className="mt-0.5 block text-xs text-dim">Aparece no aviso e no histórico de casos.</span>
        <input className="input mt-1.5" required maxLength={100} placeholder="Ex.: Sem convites" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
      </label>

      <fieldset>
        <legend className="text-sm font-medium text-mist">O que a regra procura</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {ruleTypes.map((t) => (
            <label key={t.ruleType} className={cn("flex cursor-pointer gap-3 rounded border px-3 py-2.5", r.ruleType === t.ruleType ? "border-lime/60 bg-lime/5" : "border-tide/60 hover:border-tide")}>
              <input type="radio" name="tipo" className="mt-1 accent-lime" checked={r.ruleType === t.ruleType} onChange={() => set({ ruleType: t.ruleType })} />
              <span>
                <span className="block text-sm text-mist">{t.label}</span>
                <span className="block text-xs text-dim">{t.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {r.ruleType === "message_spam" && (
        <div className="grid max-w-md gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-mist">Mensagens</span>
            <input className="input mt-1.5" type="number" required min={2} max={100} value={r.messageLimit ?? ""} onChange={(e) => setR({ ...r, messageLimit: num(e.target.value) })} />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-mist">Em quantos segundos</span>
            <input className="input mt-1.5" type="number" required min={1} max={300} value={r.windowSeconds ?? ""} onChange={(e) => setR({ ...r, windowSeconds: num(e.target.value) })} />
          </label>
          <p className="text-xs text-dim sm:col-span-2">
            Ex.: {r.messageLimit ?? "?"} mensagens em {r.windowSeconds ?? "?"} segundos. A mensagem que passar do limite é a que recebe a ação.
          </p>
        </div>
      )}
      {r.ruleType === "mention_spam" && (
        <label className="block max-w-xs">
          <span className="text-sm font-medium text-mist">Menções por mensagem</span>
          <span className="mt-0.5 block text-xs text-dim">Pessoas, cargos e @everyone contam. A partir deste número, a regra age.</span>
          <input className="input mt-1.5" type="number" required min={2} max={100} value={r.mentionLimit ?? ""} onChange={(e) => setR({ ...r, mentionLimit: num(e.target.value) })} />
        </label>
      )}

      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-mist">O que a MABEL faz</span>
          <select className="input mt-1.5" value={r.action} onChange={(e) => set({ action: e.target.value })}>
            {ruleActions.map((a) => (
              <option key={a.action} value={a.action}>
                {a.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-dim">
            {r.action === "warn" ? "A mensagem fica; a pessoa recebe uma advertência registrada nos casos." : r.action === "delete" ? "A mensagem é apagada e a pessoa recebe um aviso rápido no canal." : "A mensagem é apagada e a pessoa fica sem falar pelo tempo escolhido. Vira um caso no histórico."}
          </span>
        </label>
        {r.action === "timeout" && (
          <label className="block">
            <span className="text-sm font-medium text-mist">Duração do castigo</span>
            <select className="input mt-1.5" value={r.timeoutSeconds ?? 600} onChange={(e) => setR({ ...r, timeoutSeconds: Number(e.target.value) })}>
              {!duracoes.some((d) => d.s === r.timeoutSeconds) && r.timeoutSeconds && <option value={r.timeoutSeconds}>{duracaoTexto(r.timeoutSeconds)}</option>}
              {duracoes.map((d) => (
                <option key={d.s} value={d.s}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Escolher label="Canais e categorias liberados" ajuda="A regra não vale nesses canais (nem nos canais de uma categoria escolhida)." opcoes={canais} valor={r.exemptChannelIds} onChange={(v) => setR({ ...r, exemptChannelIds: v })} prefixo="#" />
        <Escolher label="Cargos liberados" ajuda="Quem tem um desses cargos não é afetado. A equipe com Gerenciar mensagens já fica de fora." opcoes={cargos} valor={r.exemptRoleIds} onChange={(v) => setR({ ...r, exemptRoleIds: v })} prefixo="@" />
      </div>

      <label className="flex items-center gap-3 text-sm text-mist">
        <input type="checkbox" className="h-4 w-4 accent-lime" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} /> Regra ligada
      </label>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
        <button type="submit" disabled={salvando} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
        </button>
        <button type="button" disabled={salvando} onClick={onCancel} className="btn btn-ghost min-h-11 px-6">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ───────── Regras ───────── */

function Regras({ base }: { base: string }) {
  const [lista, setLista] = useState<RegraSalva[] | null>(null);
  const [canais, setCanais] = useState<Item[] | null>(null);
  const [cargos, setCargos] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<RegraSalva | "nova" | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const url = `${base}/rules`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar as regras.");
      setLista(d.rules);
      setCanais(d.channels && d.categories ? [...d.categories.map((c: Item) => ({ ...c, name: `${c.name} (categoria)` })), ...d.channels] : null);
      setCargos(d.roles);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar as regras.");
    }
  }, [url]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const enviar = async (atual: RegraSalva | null, r: Regra): Promise<string | null> => {
    const res = await fetch(atual ? `${url}/${atual.id}` : url, {
      method: atual ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(atual ? { expectedRevision: atual.revision, settings: r } : r),
    }).catch(() => null);
    const d = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      if (res?.status === 409) void carregar();
      return d?.error ?? "Não foi possível salvar.";
    }
    return null;
  };

  const salvar = async (r: Regra) => {
    const atual = editando && editando !== "nova" ? editando : null;
    const erroSalvar = await enviar(atual, r);
    if (erroSalvar) return erroSalvar;
    setEditando(null);
    setAviso(`A regra “${r.name.trim()}” foi salva. A MABEL passa a usar em até 30 segundos.`);
    await carregar();
    return null;
  };

  const alternar = async (r: RegraSalva) => {
    setOcupado(r.id);
    const { id: _id, revision: _rev, ...dados } = r;
    const e = await enviar(r, { ...dados, enabled: !r.enabled });
    if (e) setErro(e);
    else setAviso(`A regra “${r.name}” foi ${r.enabled ? "desligada" : "ligada"}.`);
    setOcupado(null);
    await carregar();
  };

  const excluir = async (r: RegraSalva) => {
    setOcupado(r.id);
    const res = await fetch(`${url}/${r.id}?revision=${r.revision}`, { method: "DELETE" }).catch(() => null);
    const d = await res?.json().catch(() => ({}));
    if (!res?.ok) setErro(d?.error ?? "Não foi possível excluir.");
    else setAviso(`A regra “${r.name}” foi excluída. Os casos que ela gerou continuam no histórico.`);
    setConfirmar(null);
    setOcupado(null);
    await carregar();
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando === "nova" ? "Nova regra" : `Editar “${editando.name}”`}</h2>
        <Editor key={editando === "nova" ? "nova" : `${editando.id}-${editando.revision}`} inicial={editando === "nova" ? normalizar(nova()) : editando} canais={canais} cargos={cargos} onCancel={() => setEditando(null)} onSave={salvar} />
      </div>
    );

  return (
    <div className="space-y-6">
      {aviso && (
        <Aviso tipo="ok" onClose={() => setAviso(null)}>
          {aviso}
        </Aviso>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex justify-end">
        <button type="button" disabled={!lista} onClick={() => { setAviso(null); setEditando("nova"); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Nova regra
        </button>
      </div>
      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando regras…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((r) => {
            const exc = r.exemptChannelIds.length + r.exemptRoleIds.length;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex items-center gap-2 font-medium text-mist">
                    {r.name}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", r.enabled ? "bg-lime/15 text-lime" : "bg-night text-dim")}>{r.enabled ? "Ligada" : "Desligada"}</span>
                  </p>
                  <p className="mt-1 text-xs text-fog">{resumo(r)}</p>
                  {exc > 0 && <p className="mt-0.5 text-xs text-dim">{exc} {exc === 1 ? "exceção" : "exceções"}</p>}
                </div>
                <div className="flex items-center gap-1">
                  {confirmar === r.id ? (
                    <>
                      <span className="mr-1 text-xs text-danger">Excluir esta regra?</span>
                      <button type="button" disabled={ocupado === r.id} onClick={() => void excluir(r)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                        {ocupado === r.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Confirmar"}
                      </button>
                      <button type="button" onClick={() => setConfirmar(null)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night">
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={ocupado === r.id} onClick={() => void alternar(r)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist disabled:opacity-50">
                        {ocupado === r.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : r.enabled ? "Desligar" : "Ligar"}
                      </button>
                      <button type="button" aria-label={`Editar ${r.name}`} onClick={() => { setAviso(null); setEditando(r); }} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Excluir ${r.name}`} onClick={() => setConfirmar(r.id)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">Nenhuma regra ainda. Use “Nova regra” para a MABEL cuidar de convites, links, menções em massa ou excesso de mensagens.</p>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        Quem pode <strong className="text-fog">Gerenciar mensagens</strong> nunca é afetado. Para apagar mensagens e aplicar castigos, a MABEL precisa de <strong className="text-fog">Gerenciar mensagens</strong> e <strong className="text-fog">Moderar membros</strong>, e o cargo dela precisa estar acima do cargo da pessoa.
      </p>
    </div>
  );
}

/* ───────── Casos ───────── */

const data = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Casos({ base }: { base: string }) {
  const [estado, setEstado] = useState<"all" | CaseState>("all");
  const [acao, setAcao] = useState<"all" | CaseAction>("all");
  const [lista, setLista] = useState<Caso[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [proxima, setProxima] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [revogando, setRevogando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const buscar = useCallback(
    async (antes: string | null) => {
      setCarregando(true);
      try {
        const q = new URLSearchParams({ state: estado, action: acao });
        if (antes) q.set("before", antes);
        const r = await fetch(`${base}/cases?${q}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os casos.");
        setLista((x) => (antes ? [...(x ?? []), ...d.cases] : d.cases));
        setNomes((x) => ({ ...x, ...d.names }));
        setProxima(d.next);
        setErro(null);
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível carregar os casos.");
      }
      setCarregando(false);
    },
    [base, estado, acao],
  );
  useEffect(() => {
    void buscar(null);
  }, [buscar]);

  const quem = (id: string) => nomes[id] ?? `usuário ${id}`;

  const revogar = async (c: Caso) => {
    setOcupado(true);
    const r = await fetch(`${base}/cases/${c.id}/revoke`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: c.revision, reason: motivo }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setOcupado(false);
    if (!r?.ok) {
      setErro(d?.error ?? "Não foi possível revogar.");
      return;
    }
    setLista((x) => x?.map((y) => (y.id === c.id ? d.case : y)) ?? null);
    setRevogando(null);
    setMotivo("");
    setAviso(`A advertência do caso #${c.id} foi revogada. O histórico continua guardado.`);
  };

  return (
    <div className="space-y-6">
      {aviso && (
        <Aviso tipo="ok" onClose={() => setAviso(null)}>
          {aviso}
        </Aviso>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap gap-3">
        <label className="block w-full sm:w-48">
          <span className="text-xs text-dim">Estado</span>
          <select className="input mt-1" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
            <option value="all">Todos</option>
            {Object.entries(caseStates).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="block w-full sm:w-56">
          <span className="text-xs text-dim">Tipo</span>
          <select className="input mt-1" value={acao} onChange={(e) => setAcao(e.target.value as typeof acao)}>
            <option value="all">Todos</option>
            {Object.entries(caseActions).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando casos…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((c) => (
            <li key={c.id} className="py-4">
              <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-dim">#{c.id}</span>
                    <span className="font-medium text-mist">{caseActions[c.action]}</span>
                    {c.action === "timeout" && c.timeoutSeconds && <span className="text-fog">· {duracaoTexto(c.timeoutSeconds)}</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", c.state === "applied" ? "bg-lime/15 text-lime" : c.state === "revoked" ? "bg-night text-dim line-through" : "bg-gold/15 text-gold")}>{caseStates[c.state]}</span>
                  </p>
                  <p className="mt-1 text-sm text-mist">{quem(c.targetUserId)}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm text-fog">{c.reason}</p>
                  <p className="mt-1.5 text-xs text-dim">
                    por {quem(c.createdBy)} · {data(c.createdAt)}
                  </p>
                  {c.state === "revoked" && (
                    <p className="mt-1 text-xs text-dim">
                      Revogado por {quem(c.revokedBy ?? "")} em {data(c.revokedAt!)}: {c.revocationReason}
                    </p>
                  )}
                </div>
                {c.action === "warn" && c.state === "applied" && revogando !== c.id && (
                  <button type="button" onClick={() => { setRevogando(c.id); setMotivo(""); }} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-sm text-fog hover:bg-night hover:text-mist">
                    <RotateCcw className="h-4 w-4" aria-hidden /> Revogar
                  </button>
                )}
              </div>
              {revogando === c.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void revogar(c);
                  }}
                  className="mt-3 max-w-xl space-y-2"
                >
                  <label className="block">
                    <span className="text-xs text-dim">Por que revogar? (fica no histórico)</span>
                    <textarea className="input mt-1 min-h-20" required maxLength={2000} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" disabled={ocupado || !motivo.trim()} className="btn btn-primary min-h-9 px-4 text-sm disabled:opacity-40">
                      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Revogar advertência"}
                    </button>
                    <button type="button" onClick={() => setRevogando(null)} className="btn btn-ghost min-h-9 px-4 text-sm">
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">Nenhum caso com esses filtros.</p>
      )}
      {proxima && (
        <button type="button" disabled={carregando} onClick={() => void buscar(proxima)} className="btn btn-ghost min-h-10 px-4 text-sm">
          {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Carregar mais"}
        </button>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        No Discord, quem pode <strong className="text-fog">Moderar membros</strong> usa <code className="text-fog">/advertir</code> para registrar uma advertência e <code className="text-fog">/casos</code> para listar, consultar e revogar. A pessoa advertida não recebe mensagem direta.
      </p>
    </div>
  );
}

/* ───────── Tela ───────── */

export function ModerationManager({ guildId }: { guildId: string }) {
  const [aba, setAba] = useState<"regras" | "casos">("regras");
  const base = useMemo(() => `/api/dashboard/guilds/${guildId}/moderation`, [guildId]);
  const abas = [
    { id: "regras", label: "Regras automáticas" },
    { id: "casos", label: "Casos" },
  ] as const;
  return (
    <div className="space-y-6">
      <div role="tablist" className="flex gap-1 border-b border-tide/60">
        {abas.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={cn("-mb-px min-h-10 border-b-2 px-4 text-sm font-medium", aba === a.id ? "border-lime text-mist" : "border-transparent text-fog hover:text-mist")}
          >
            {a.label}
          </button>
        ))}
      </div>
      {aba === "regras" ? <Regras base={base} /> : <Casos base={base} />}
    </div>
  );
}
