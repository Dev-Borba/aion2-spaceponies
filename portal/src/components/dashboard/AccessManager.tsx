"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock, X } from "lucide-react";

type Cargo = { id: string; name: string; color: number };

const cor = (c: number) => (c ? `#${c.toString(16).padStart(6, "0")}` : "var(--color-fog, #8a94a6)");

export function AccessManager({ guildId }: { guildId: string }) {
  const url = `/api/dashboard/guilds/${guildId}/access`;
  const [salvo, setSalvo] = useState<string[] | null>(null);
  const [lista, setLista] = useState<string[]>([]);
  const [cargos, setCargos] = useState<Cargo[] | null>(null);
  const [podeEditar, setPodeEditar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não foi possível carregar.");
      setSalvo(d.roleIds);
      setLista(d.roleIds);
      setCargos(d.roles);
      setPodeEditar(d.canEdit);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  }, [url]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const nome = new Map((cargos ?? []).map((c) => [c.id, c]));
  const mudou = salvo !== null && (salvo.length !== lista.length || salvo.some((x) => !lista.includes(x)));

  const salvar = async () => {
    setSalvando(true);
    setAviso(null);
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ before: salvo, roleIds: lista }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setSalvando(false);
    if (!r?.ok) {
      if (r?.status === 409) await carregar();
      setErro(d?.error ?? "Não foi possível salvar.");
      return;
    }
    setErro(null);
    setSalvo(d.roleIds);
    setLista(d.roleIds);
    setAviso(d.roleIds.length ? "Cargos salvos. Quem tem um deles já pode entrar no painel (pode levar até 1 minuto)." : "Lista salva. Agora só quem tem Gerenciar Servidor entra no painel.");
  };

  if (salvo === null)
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
    <div className="max-w-2xl space-y-6">
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded border border-lime/40 bg-lime/10 px-4 py-3 text-sm text-mist">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> {erro}
        </p>
      )}

      <section className="rounded border border-tide/60 px-4 py-3">
        <p className="text-sm font-medium text-mist">Sempre têm acesso</p>
        <p className="mt-1 text-sm text-fog">Quem é dono do servidor ou tem <strong className="text-mist">Gerenciar Servidor</strong> ou <strong className="text-mist">Administrador</strong> no Discord.</p>
      </section>

      <section>
        <p className="text-sm font-medium text-mist">Cargos com acesso ao painel</p>
        <p className="mt-0.5 text-xs text-dim">Quem tiver um destes cargos entra no painel e configura a MABEL neste servidor, igual à administração. Só não pode mudar esta lista.</p>

        {lista.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {lista.map((id) => (
              <li key={id} className="flex items-center gap-1.5 rounded-full border border-tide bg-night px-3 py-1.5 text-sm text-mist">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: cor(nome.get(id)?.color ?? 0) }} aria-hidden />
                {nome.get(id)?.name ?? "cargo removido"}
                {podeEditar && (
                  <button type="button" aria-label={`Tirar o acesso de ${nome.get(id)?.name ?? id}`} onClick={() => setLista(lista.filter((x) => x !== id))} className="ml-0.5 text-fog hover:text-danger">
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded border border-dashed border-tide px-4 py-5 text-center text-sm text-fog">Nenhum cargo extra. Só a administração entra no painel.</p>
        )}

        {podeEditar ? (
          cargos ? (
            <select
              aria-label="Adicionar cargo"
              className="input mt-4 max-w-sm"
              value=""
              onChange={(e) => {
                if (e.target.value && lista.length < 25) setLista([...lista, e.target.value]);
              }}
            >
              <option value="">Adicionar cargo…</option>
              {cargos
                .filter((c) => !lista.includes(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    @{c.name}
                  </option>
                ))}
            </select>
          ) : (
            <p className="mt-4 text-xs text-fog">Não consegui ler os cargos do servidor agora. Tente recarregar a página.</p>
          )
        ) : (
          <p className="mt-4 flex items-center gap-2 text-xs text-fog">
            <Lock className="h-3.5 w-3.5" aria-hidden /> Você entrou por cargo. Só quem tem Gerenciar Servidor muda esta lista.
          </p>
        )}
      </section>

      {podeEditar && (
        <div className="flex flex-wrap gap-3 border-t border-tide/60 pt-5">
          <button type="button" disabled={!mudou || salvando} onClick={() => void salvar()} className="btn btn-primary min-h-11 px-6 disabled:opacity-40">
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Salvar
          </button>
          <button type="button" disabled={!mudou || salvando} onClick={() => { setLista(salvo); setErro(null); }} className="btn btn-ghost min-h-11 px-6 disabled:opacity-40">
            Desfazer
          </button>
        </div>
      )}

      <p className="text-xs leading-relaxed text-dim">
        Dê acesso só a cargos de confiança: quem entra pode mudar alertas, moderação, tickets e o resto. Tudo fica registrado, com quem fez e quando. Ao tirar o cargo de alguém no Discord, o acesso some em até 1 minuto.
      </p>
    </div>
  );
}
