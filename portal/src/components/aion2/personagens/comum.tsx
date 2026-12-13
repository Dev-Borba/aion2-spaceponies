"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Search, X } from "lucide-react";
import type { AtributoItem, Busca, Ficha } from "@/lib/aion2/official";
import { NOME_MAX, REGIOES } from "@/lib/aion2/character-search";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { cn } from "@/lib/cn";

/** Personagem escolhido: região, servidor e id oficial (vai na URL como regiao~servidor~id). */
export type Ref = { regiao: string; servidor: string; id: string };

export const refParaTexto = (r: Ref) => `${r.regiao}~${r.servidor}~${r.id}`;
export function textoParaRef(v: string | null | undefined): Ref | null {
  const [regiao, servidor, id] = String(v ?? "").split("~");
  return regiao && /^\d{1,6}$/.test(servidor ?? "") && /^[A-Za-z0-9_\-=]{10,120}$/.test(id ?? "") ? { regiao, servidor, id } : null;
}
export const caminho = (r: Ref) => `/api/aion2/personagens/${r.regiao}/${r.servidor}/${encodeURIComponent(r.id)}`;
export const paginaDaFicha = (r: Ref) => `/aion2/personagens/${r.regiao}/${r.servidor}/${encodeURIComponent(r.id)}`;

/** GET em JSON. Se o site pedir calma (429), espera e tenta de novo algumas vezes. */
export async function pegar<T>(url: string, tentativas = 3): Promise<T> {
  for (let i = 0; ; i++) {
    const r = await fetch(url).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (r?.ok) return d as T;
    if (r?.status === 429 && i < tentativas) {
      await new Promise((ok) => setTimeout(ok, 3000 + i * 2000));
      continue;
    }
    throw new Error(d?.error ?? "Não foi possível carregar agora. Tente de novo em instantes.");
  }
}

export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR"));
/** "206", "+60", "5.2%" → número; texto que não é número fica de fora da diferença. */
export function paraNumero(v: string): number | null {
  const n = Number(v.replace(/[+\s]/g, "").replace(/%$/, "").replace(/,/g, ""));
  return v.trim() && Number.isFinite(n) ? n : null;
}
export const temPct = (v: string) => v.trim().endsWith("%");

export function Diferenca({ a, b, pct = false }: { a: number | null; b: number | null; pct?: boolean }) {
  if (a === null && b === null) return <span className="text-dim">—</span>;
  const d = Math.round(((b ?? 0) - (a ?? 0)) * 100) / 100;
  if (d === 0) return <span className="text-dim">=</span>;
  return (
    <span className={cn("font-mono tabular-nums", d > 0 ? "text-lime" : "text-danger")}>
      {d > 0 ? "+" : "−"}
      {Math.abs(d).toLocaleString("pt-BR")}
      {pct ? "%" : ""}
    </span>
  );
}

export function Icone({ src, grau, size = 40 }: { src: string | null; grau?: string; size?: number }) {
  return src ? (
    // Ícone oficial do item.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" className="shrink-0 rounded border-2 bg-night object-contain" style={{ borderColor: grau ? corDoGrau(grau) : undefined, width: size, height: size }} />
  ) : (
    <span className="shrink-0 rounded border-2 border-dashed border-tide/60 bg-night" style={{ width: size, height: size }} aria-hidden />
  );
}

/* ───────── Escolher um personagem ───────── */

export function Escolher({ rotulo, ficha, carregando, erro, onEscolher, onTrocar }: { rotulo: string; ficha: Ficha | null; carregando: boolean; erro: string | null; onEscolher: (r: Ref) => void; onTrocar: () => void }) {
  const [nome, setNome] = useState("");
  const [regiao, setRegiao] = useState("la");
  const [res, setRes] = useState<(Busca & { regiao: string }) | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    setBuscando(true);
    setErroBusca(null);
    try {
      const d = await pegar<Busca>(`/api/aion2/personagens?${new URLSearchParams({ nome: nome.trim(), regiao })}`);
      setRes({ ...d, regiao });
    } catch (err) {
      setRes(null);
      setErroBusca((err as Error).message);
    } finally {
      setBuscando(false);
    }
  }

  if (carregando)
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 border border-tide/60 bg-night/40 p-5 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…
      </div>
    );

  if (ficha)
    return (
      <div className="flex items-center gap-4 border border-tide/60 bg-night/40 p-4">
        {ficha.imagem ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ficha.imagem} alt="" width={64} height={64} referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded-full border border-tide/60 bg-night object-cover" />
        ) : (
          <span className="h-16 w-16 shrink-0 rounded-full border border-tide/60 bg-night" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="hud-label">{rotulo}</p>
          <Link href={paginaDaFicha({ regiao: ficha.regiao, servidor: ficha.serverId, id: ficha.id })} className="block truncate font-display text-xl text-mist hover:text-ember">
            {ficha.nome}
          </Link>
          <p className="truncate text-xs text-fog">
            {[ficha.classe, ficha.nivel !== null ? `nível ${ficha.nivel}` : "", ficha.raca, ficha.servidor].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button type="button" onClick={onTrocar} className="btn btn-ghost min-h-10 shrink-0 px-3 text-xs" aria-label={`Trocar: ${rotulo}`}>
          <X className="h-4 w-4" aria-hidden /> Trocar
        </button>
      </div>
    );

  return (
    <div className="space-y-3 border border-tide/60 bg-night/40 p-4">
      <p className="hud-label">{rotulo}</p>
      <form onSubmit={buscar} className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_MAX} autoComplete="off" placeholder="Nome do personagem" aria-label={`Nome: ${rotulo}`} className="input" />
        <select value={regiao} onChange={(e) => setRegiao(e.target.value)} aria-label="Região" className="input">
          {REGIOES.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <button type="submit" disabled={buscando} className="btn btn-primary min-h-11 px-4 disabled:opacity-50">
          {buscando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} Buscar
        </button>
      </form>
      {(erroBusca || erro) && (
        <p role="alert" className="border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-mist">
          {erroBusca || erro}
        </p>
      )}
      {res && (
        <div aria-live="polite">
          <p className="mb-2 text-xs text-dim">
            {res.total === 0 ? "Nenhum personagem com esse nome." : res.total > res.lista.length ? `Mostrando ${res.lista.length} de ${res.total}. Digite o nome mais completo para achar mais rápido.` : `${res.total} encontrado${res.total === 1 ? "" : "s"}. Escolha um:`}
          </p>
          <ul className="max-h-72 divide-y divide-tide/40 overflow-y-auto border border-tide/40" data-lenis-prevent>
            {res.lista.map((c) => (
              <li key={`${c.serverId}-${c.id}`}>
                <button type="button" onClick={() => onEscolher({ regiao: res.regiao, servidor: c.serverId, id: c.id })} className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-night">
                  {c.imagem ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imagem} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full border border-tide/60 bg-night object-cover" />
                  ) : (
                    <span className="h-9 w-9 shrink-0 rounded-full border border-tide/60 bg-night" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-mist">{c.nome}</span>
                    <span className="block truncate text-xs text-fog">{[c.classe, c.nivel !== null ? `nível ${c.nivel}` : "", c.raca, c.servidor].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ───────── Somas ───────── */

/** Total de um atributo: base + o que o encantamento soma. Pedras com o mesmo atributo somam. */
export function somar(lista: AtributoItem[]) {
  const m = new Map<string, { n: number | null; txt: string[]; pct: boolean }>();
  for (const at of lista) {
    const base = paraNumero(at.valor);
    const extra = paraNumero(at.extra) ?? 0;
    const atual = m.get(at.nome) ?? { n: 0, txt: [], pct: false };
    atual.n = atual.n === null || base === null ? null : atual.n + base + extra;
    atual.txt.push(extra ? `${at.valor} +${at.extra}` : at.valor);
    atual.pct ||= temPct(at.valor);
    m.set(at.nome, atual);
  }
  return m;
}

