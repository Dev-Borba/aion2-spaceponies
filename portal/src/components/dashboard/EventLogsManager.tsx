"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { eventLogTypes, grupos } from "@/lib/data/event-log-types";

type Evento = { eventType: string; enabled: boolean; channelId: string | null };
type Dados = { name: string; defaultChannelId: string | null; events: Evento[] };
type Config = Dados & { id: string; revision: number };
type Canal = { id: string; name: string };

const novo = (): Dados => ({ name: "Logs do servidor", defaultChannelId: null, events: eventLogTypes.map((t) => ({ eventType: t.eventType, enabled: false, channelId: null })) });
const rotulo = new Map(eventLogTypes.map((t) => [t.eventType, t.label]));

function Editor({ inicial, canais, onCancel, onSave }: { inicial: Dados; canais: Canal[] | null; onCancel: () => void; onSave: (d: Dados) => Promise<string | null> }) {
  const [d, setD] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const setEv = (tipo: string, e: Partial<Evento>) => setD((x) => ({ ...x, events: x.events.map((ev) => (ev.eventType === tipo ? { ...ev, ...e } : ev)) }));
  const setGrupo = (g: string, enabled: boolean) => setD((x) => ({ ...x, events: x.events.map((ev) => (eventLogTypes.find((t) => t.eventType === ev.eventType)?.group === g ? { ...ev, enabled } : ev)) }));
  const ligados = d.events.filter((e) => e.enabled).length;

  const selectCanal = (valor: string | null, onChange: (v: string | null) => void, vazio: string, label: string) =>
    canais ? (
      <select aria-label={label} className="input" value={valor ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{vazio}</option>
        {canais.map((c) => (
          <option key={c.id} value={c.id}>
            #{c.name}
          </option>
        ))}
      </select>
    ) : (
      <input aria-label={label} className="input font-mono" inputMode="numeric" placeholder={vazio} value={valor ?? ""} onChange={(e) => onChange(e.target.value.replace(/\D/g, "") || null)} />
    );

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(await onSave(d));
        setSalvando(false);
      }}
      className="space-y-8"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-mist">Nome</span>
          <span className="mt-0.5 block text-xs text-dim">Só para a administração se achar na lista.</span>
          <input className="input mt-1.5" required maxLength={100} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </label>
        <div>
          <span className="text-sm font-medium text-mist">Canal padrão</span>
          <span className="mt-0.5 block text-xs text-dim">Para onde vão os eventos ligados que não têm canal próprio.</span>
          <div className="mt-1.5">{selectCanal(d.defaultChannelId, (v) => setD({ ...d, defaultChannelId: v }), "Sem canal padrão", "Canal padrão")}</div>
        </div>
      </div>

      <div className="space-y-6">
        <p className="text-sm text-fog">
          {ligados} de {d.events.length} eventos ligados
        </p>
        {(Object.keys(grupos) as (keyof typeof grupos)[]).map((g) => {
          const tipos = eventLogTypes.filter((t) => t.group === g);
          const todos = tipos.every((t) => d.events.find((e) => e.eventType === t.eventType)?.enabled);
          return (
            <fieldset key={g} className="rounded border border-tide/60">
              <legend className="sr-only">{grupos[g]}</legend>
              <div className="flex items-center justify-between gap-3 border-b border-tide/60 px-4 py-2.5">
                <span className="text-sm font-semibold text-mist">{grupos[g]}</span>
                <label className="flex items-center gap-2 text-xs text-fog">
                  <input type="checkbox" className="accent-lime" checked={todos} onChange={(e) => setGrupo(g, e.target.checked)} /> Ligar todos
                </label>
              </div>
              <ul className="divide-y divide-tide/40">
                {tipos.map((t) => {
                  const ev = d.events.find((e) => e.eventType === t.eventType)!;
                  return (
                    <li key={t.eventType} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                      <label className="flex min-w-0 flex-1 basis-56 items-center gap-3 text-sm">
                        <input type="checkbox" className="h-4 w-4 accent-lime" checked={ev.enabled} onChange={(e) => setEv(t.eventType, { enabled: e.target.checked })} />
                        <span className={ev.enabled ? "text-mist" : "text-fog"}>{t.label}</span>
                      </label>
                      <div className={cn("w-full sm:w-64", !ev.enabled && "opacity-50")}>{selectCanal(ev.channelId, (v) => setEv(t.eventType, { channelId: v }), "Usar o canal padrão", `Canal de ${t.label}`)}</div>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>

      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
        </p>
      )}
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

export function EventLogsManager({ guildId }: { guildId: string }) {
  const [lista, setLista] = useState<Config[] | null>(null);
  const [canais, setCanais] = useState<Canal[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Config | "novo" | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const base = `/api/dashboard/guilds/${guildId}/event-logs`;
  const nomeCanal = useMemo(() => new Map((canais ?? []).map((c) => [c.id, c.name])), [canais]);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(base, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar os registros.");
      setLista(d.configs);
      setCanais(d.channels);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os registros.");
    }
  }, [base]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const salvar = async (d: Dados): Promise<string | null> => {
    const atual = editando && editando !== "novo" ? editando : null;
    const r = await fetch(atual ? `${base}/${atual.id}` : base, {
      method: atual ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(atual ? { expectedRevision: atual.revision, settings: d } : d),
    }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    if (!r?.ok) {
      if (r?.status === 409) void carregar();
      return res?.error ?? "Não foi possível salvar.";
    }
    setEditando(null);
    setAviso(`“${res.config.name}” foi salvo. A MABEL passa a usar em até 30 segundos.`);
    await carregar();
    return null;
  };

  const excluir = async (c: Config) => {
    setOcupado(true);
    const r = await fetch(`${base}/${c.id}?revision=${c.revision}`, { method: "DELETE" }).catch(() => null);
    const res = await r?.json().catch(() => ({}));
    if (!r?.ok) setErro(res?.error ?? "Não foi possível excluir.");
    else setAviso(`“${c.name}” foi excluído. A MABEL para de registrar esses eventos em até 30 segundos.`);
    setConfirmar(null);
    setOcupado(false);
    await carregar();
  };

  if (editando)
    return (
      <div>
        <h2 className="mb-6 text-lg font-semibold text-mist">{editando === "novo" ? "Nova configuração de registros" : `Editar “${editando.name}”`}</h2>
        <Editor key={editando === "novo" ? "novo" : `${editando.id}-${editando.revision}`} inicial={editando === "novo" ? novo() : { name: editando.name, defaultChannelId: editando.defaultChannelId, events: editando.events }} canais={canais} onCancel={() => setEditando(null)} onSave={salvar} />
      </div>
    );

  return (
    <div className="space-y-6">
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
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" disabled={!lista} onClick={() => { setAviso(null); setEditando("novo"); }} className="btn btn-primary min-h-10 px-4 text-sm disabled:opacity-40">
          <Plus className="h-4 w-4" aria-hidden /> Nova configuração
        </button>
      </div>
      {!lista ? (
        !erro && (
          <p className="flex items-center gap-2 text-sm text-fog">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando registros…
          </p>
        )
      ) : lista.length ? (
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {lista.map((c) => {
            const ligados = c.events.filter((e) => e.enabled);
            return (
              <li key={c.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-medium text-mist">{c.name}</p>
                  <p className="mt-1 text-xs text-dim">
                    {ligados.length} de {c.events.length} eventos ligados · canal padrão {c.defaultChannelId ? `#${nomeCanal.get(c.defaultChannelId) ?? "removido"}` : "não escolhido"}
                  </p>
                  {ligados.length > 0 && <p className="mt-2 text-xs text-fog">{ligados.map((e) => rotulo.get(e.eventType)).join(" · ")}</p>}
                </div>
                <div className="flex items-center gap-1">
                  {confirmar === c.id ? (
                    <>
                      <span className="mr-1 text-xs text-danger">Excluir esta configuração?</span>
                      <button type="button" disabled={ocupado} onClick={() => void excluir(c)} className="min-h-9 rounded bg-danger/90 px-3 text-sm font-medium text-white hover:bg-danger disabled:opacity-50">
                        {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Confirmar"}
                      </button>
                      <button type="button" onClick={() => setConfirmar(null)} className="min-h-9 rounded px-3 text-sm text-fog hover:bg-night">
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" aria-label={`Editar ${c.name}`} onClick={() => { setAviso(null); setEditando(c); }} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Excluir ${c.name}`} onClick={() => setConfirmar(c.id)} className="flex h-9 w-9 items-center justify-center rounded text-fog hover:bg-night hover:text-danger">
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
        <p className="rounded border border-dashed border-tide px-4 py-8 text-center text-sm text-fog">Nenhum registro configurado. Use “Nova configuração” para escolher quais eventos a MABEL anota e em qual canal.</p>
      )}
      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        A MABEL precisa ver e enviar mensagens nos canais escolhidos. Para mostrar quem baniu, expulsou ou castigou alguém, ela precisa de <strong className="text-fog">Ver registro de auditoria</strong>. Mensagens apagadas de antes da MABEL ligar aparecem sem o texto.
      </p>
    </div>
  );
}
