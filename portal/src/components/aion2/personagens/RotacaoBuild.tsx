"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Eraser, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { Habilidade } from "@/lib/aion2/official";
import { cn } from "@/lib/cn";

/**
 * Rotação · macro + setup de um build. Quem monta é o jogador: o site oficial não publica rotações,
 * barras nem macros, então nada aqui vem pronto. Só as habilidades (nome e ícone) são as oficiais da classe.
 */

export const COLUNAS = 12;
export const LINHAS = 4;
/** "" nada · s = você segura · a = você aperta · m = a macro dispara */
export type Marca = "" | "s" | "a" | "m";
export type Passo = { id: number; botao: number; atraso: number };
export type ItemPrioridade = { id: number; nota: string };
export type Rotacao = { modo: "PvE" | "PvP"; texto: string; barra: number[]; marcas: Marca[]; macro: Passo[]; prioridade: ItemPrioridade[] };

const MAX_TEXTO = 400;
const MAX_NOTA = 60;
const MAX_PASSOS = 10;
const MAX_PRIORIDADE = 25;
const MAX_ATRASO = 5000;

export const rotacaoVazia = (): Rotacao => ({ modo: "PvE", texto: "", barra: Array(COLUNAS * LINHAS).fill(0), marcas: Array(COLUNAS).fill(""), macro: [], prioridade: [] });
export const rotacaoTemAlgo = (r: Rotacao) => !!(r.texto.trim() || r.barra.some(Boolean) || r.marcas.some(Boolean) || r.macro.length || r.prioridade.length);
/** Habilidades que podem ir para a barra: ativas e Stigma. */
export const usaveis = (cat: Habilidade[]) => cat.filter((h) => h.categoria === "Active" || h.categoria === "Dp");

/* ───────── Link: JSON curto em base64url ───────── */

const idCurto = (id: number) => (id % 10000 === 0 ? id / 10000 : id);
const idLongo = (v: number) => (v > 0 && v < 100000 ? v * 10000 : v);
const limpar = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max) : "");
const inteiro = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

function paraBase64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deBase64(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function rotacaoParaTexto(r: Rotacao): string {
  if (!rotacaoTemAlgo(r)) return "";
  const o = {
    v: 1,
    m: r.modo === "PvP" ? 1 : 0,
    t: r.texto.trim() || undefined,
    b: r.barra.flatMap((id, pos) => (id ? [[pos, idCurto(id)]] : [])),
    k: r.marcas.join(",").replace(/^,+$/, "") || undefined,
    q: r.macro.map((p) => [idCurto(p.id), p.botao, p.atraso]),
    p: r.prioridade.map((x) => (x.nota.trim() ? [idCurto(x.id), x.nota.trim()] : [idCurto(x.id)])),
  };
  return paraBase64(JSON.stringify(o));
}

export function textoParaRotacao(v: string | null | undefined, cat: Habilidade[]): Rotacao | null {
  if (!v || v.length > 6000) return null;
  try {
    const o = JSON.parse(deBase64(v)) as Record<string, unknown>;
    if (o.v !== 1) return null;
    const validos = new Set(usaveis(cat).map((h) => h.id));
    const id = (x: unknown) => {
      const n = typeof x === "number" ? idLongo(x) : 0;
      return validos.has(n) ? n : 0;
    };
    const r = rotacaoVazia();
    r.modo = o.m === 1 ? "PvP" : "PvE";
    r.texto = limpar(o.t, MAX_TEXTO);
    for (const par of Array.isArray(o.b) ? o.b.slice(0, COLUNAS * LINHAS) : []) {
      const pos = Array.isArray(par) ? inteiro(par[0], 0, COLUNAS * LINHAS - 1) : null;
      if (pos !== null) r.barra[pos] = id(par[1]);
    }
    if (typeof o.k === "string") o.k.split(",").slice(0, COLUNAS).forEach((m, i) => (r.marcas[i] = m === "s" || m === "a" || m === "m" ? m : ""));
    for (const p of Array.isArray(o.q) ? o.q.slice(0, MAX_PASSOS) : []) {
      if (!Array.isArray(p) || !id(p[0])) continue;
      r.macro.push({ id: id(p[0]), botao: inteiro(p[1], 0, COLUNAS) ?? 0, atraso: inteiro(p[2], 0, MAX_ATRASO) ?? 0 });
    }
    for (const p of Array.isArray(o.p) ? o.p.slice(0, MAX_PRIORIDADE) : []) {
      if (!Array.isArray(p) || !id(p[0])) continue;
      r.prioridade.push({ id: id(p[0]), nota: limpar(p[1], MAX_NOTA) });
    }
    return r;
  } catch {
    return null;
  }
}

/* ───────── Peças ───────── */

const MARCAS: Record<Exclude<Marca, "">, { nome: string; borda: string; barra: string; ponto: string }> = {
  s: { nome: "Você segura", borda: "border-gold/70", barra: "bg-gold", ponto: "border-gold bg-gold/30" },
  a: { nome: "Você aperta", borda: "border-aurora/70", barra: "bg-aurora", ponto: "border-aurora bg-aurora/30" },
  m: { nome: "A macro dispara", borda: "border-rune/70", barra: "bg-rune", ponto: "border-rune bg-rune/30" },
};
const proxima = (m: Marca): Marca => (m === "" ? "s" : m === "s" ? "a" : m === "a" ? "m" : "");

function IconeHab({ h, size, className }: { h: Habilidade | undefined; size?: number; className?: string }) {
  const tam = size ? { width: size, height: size } : undefined;
  if (!h?.icone) return <span className={cn("block rounded bg-night", className)} style={tam} aria-hidden />;
  return (
    // Ícone oficial da habilidade.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={h.icone} alt="" width={size ?? 48} height={size ?? 48} loading="lazy" referrerPolicy="no-referrer" className={cn("rounded border border-aurora/50 bg-night object-contain", className)} style={tam} />
  );
}

const Rotulo = ({ children }: { children: React.ReactNode }) => <h3 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-dim">{children}</h3>;

type Alvo = { tipo: "barra"; pos: number } | { tipo: "macro"; i: number } | { tipo: "prioridade" } | null;

function EscolherHabilidade({ titulo, lista, atual, onEscolher, onLimpar, onFechar }: { titulo: string; lista: Habilidade[]; atual?: number; onEscolher: (h: Habilidade) => void; onLimpar?: () => void; onFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const b = busca.trim().toLowerCase();
  const filtradas = lista.filter((h) => !b || h.nome.toLowerCase().includes(b));
  return (
    <div className="space-y-3 border border-tide/60 bg-night/70 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-mist">{titulo}</p>
        <span className="flex items-center gap-1">
          {onLimpar && (
            <button type="button" onClick={onLimpar} className="btn btn-ghost min-h-9 px-3 text-xs">
              <Eraser className="h-4 w-4" aria-hidden /> Deixar vazio
            </button>
          )}
          <button type="button" onClick={onFechar} className="btn btn-ghost min-h-9 px-2" aria-label="Fechar">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
        <input value={busca} onChange={(e) => setBusca(e.target.value.slice(0, 40))} placeholder="Buscar habilidade" aria-label="Buscar habilidade" className="input pl-9" autoFocus />
      </label>
      <ul className="grid max-h-80 gap-px overflow-y-auto bg-tide/40 sm:grid-cols-2 lg:grid-cols-3" data-lenis-prevent>
        {filtradas.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => onEscolher(h)} className={cn("flex w-full items-center gap-3 bg-abyss p-2.5 text-left hover:bg-night", h.id === atual && "bg-gold/5")}>
              <IconeHab h={h} size={32} />
              <span className="min-w-0">
                <span className="block truncate text-sm text-mist">{h.nome}</span>
                <span className="block text-xs text-dim">{h.categoria === "Dp" ? "Stigma" : "Ativa"}</span>
              </span>
            </button>
          </li>
        ))}
        {filtradas.length === 0 && <li className="bg-abyss p-3 text-sm text-fog">Nenhuma habilidade com esse nome.</li>}
      </ul>
    </div>
  );
}

/* ───────── Seção ───────── */

export function RotacaoBuild({ catalogo, valor, onMudar }: { catalogo: Habilidade[]; valor: Rotacao; onMudar: (r: Rotacao) => void }) {
  const lista = useMemo(() => usaveis(catalogo), [catalogo]);
  const porId = useMemo(() => new Map(catalogo.map((h) => [h.id, h])), [catalogo]);
  const [editando, setEditando] = useState(!rotacaoTemAlgo(valor));
  const [alvo, setAlvo] = useState<Alvo>(null);
  const r = valor;
  const mudar = (v: Partial<Rotacao>) => onMudar({ ...r, ...v });
  const temAlgo = rotacaoTemAlgo(r);

  const escolher = (h: Habilidade) => {
    if (!alvo) return;
    if (alvo.tipo === "barra") {
      const barra = [...r.barra];
      barra[alvo.pos] = h.id;
      mudar({ barra });
    } else if (alvo.tipo === "macro") {
      const macro = [...r.macro];
      macro[alvo.i] = alvo.i < macro.length ? { ...macro[alvo.i], id: h.id } : { id: h.id, botao: r.barra.indexOf(h.id) >= 0 ? (r.barra.indexOf(h.id) % COLUNAS) + 1 : 0, atraso: 10 };
      mudar({ macro });
    } else {
      mudar({ prioridade: [...r.prioridade, { id: h.id, nota: "" }].slice(0, MAX_PRIORIDADE) });
    }
    setAlvo(null);
  };
  const mover = <T,>(xs: T[], i: number, d: number) => {
    const ys = [...xs];
    const j = i + d;
    if (j < 0 || j >= ys.length) return ys;
    [ys[i], ys[j]] = [ys[j], ys[i]];
    return ys;
  };

  const tituloAlvo =
    alvo?.tipo === "barra" ? `Barra ${(alvo.pos % COLUNAS) + 1}, linha ${Math.floor(alvo.pos / COLUNAS)}` : alvo?.tipo === "macro" ? `Passo ${String(alvo.i + 1).padStart(2, "0")} da macro` : "Adicionar à prioridade";
  const seletor = alvo && (
    <EscolherHabilidade
      titulo={tituloAlvo}
      lista={lista}
      atual={alvo.tipo === "barra" ? r.barra[alvo.pos] : alvo.tipo === "macro" ? r.macro[alvo.i]?.id : undefined}
      onEscolher={escolher}
      onLimpar={
        alvo.tipo === "barra" && r.barra[alvo.pos]
          ? () => {
              const barra = [...r.barra];
              barra[alvo.pos] = 0;
              mudar({ barra });
              setAlvo(null);
            }
          : undefined
      }
      onFechar={() => setAlvo(null)}
    />
  );

  const colunas = Array.from({ length: COLUNAS }, (_, c) => c);
  const slot = (l: number, c: number) => {
    const pos = l * COLUNAS + c;
    const h = porId.get(r.barra[pos]);
    const m = r.marcas[c];
    const conteudo = h ? <IconeHab h={h} className="h-3/5 w-3/5" /> : null;
    const classe = cn(
      "relative grid aspect-square w-full place-items-center rounded-md border bg-night/60",
      h ? (m ? MARCAS[m].borda : "border-tide/70") : cn("border-dashed", m ? MARCAS[m].borda : "border-tide/60"),
      editando && "hover:border-gold",
      alvo?.tipo === "barra" && alvo.pos === pos && "ring-2 ring-gold",
    );
    return editando ? (
      <button key={`s${pos}`} type="button" onClick={() => setAlvo({ tipo: "barra", pos })} className={classe} aria-label={`Barra ${c + 1}, linha ${l}: ${h?.nome ?? "vazio"}`} title={h?.nome}>
        {conteudo}
      </button>
    ) : (
      <div key={`s${pos}`} className={classe} title={h?.nome}>
        {conteudo}
        {h && <span className="sr-only">{`Barra ${c + 1}, linha ${l}: ${h.nome}`}</span>}
      </div>
    );
  };
  const numero = (c: number) => {
    const m = r.marcas[c];
    const traco = m && <span className={cn("absolute inset-x-0 -bottom-0.5 h-0.5 rounded", MARCAS[m].barra)} aria-hidden />;
    return editando ? (
      <button
        key={`n${c}`}
        type="button"
        onClick={() => {
          const marcas = [...r.marcas];
          marcas[c] = proxima(marcas[c]);
          mudar({ marcas });
        }}
        className="relative grid h-7 place-items-center rounded bg-deep/80 text-xs text-fog hover:text-mist"
        aria-label={`Barra ${c + 1}: ${m ? MARCAS[m].nome : "sem marca"}. Clique para mudar.`}
      >
        {c + 1}
        {traco}
      </button>
    ) : (
      <span key={`n${c}`} className="relative grid h-7 place-items-center rounded bg-deep/80 text-xs text-fog">
        {c + 1}
        {traco}
      </span>
    );
  };
  const linhaDaBarra = (celula: (c: number) => React.ReactNode, fim: React.ReactNode, k: string) => [
    ...colunas.slice(0, 8).map(celula),
    <span key={`${k}-meio`} aria-hidden />,
    ...colunas.slice(8).map(celula),
    fim,
  ];

  return (
    <section aria-labelledby="bp-rotacao" className="border border-tide/60 bg-abyss/60 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="bp-rotacao" className="font-display text-2xl text-mist">
          Rotação · macro + setup
          {editando ? (
            <select value={r.modo} onChange={(e) => mudar({ modo: e.target.value === "PvP" ? "PvP" : "PvE" })} aria-label="Modo" className="input ml-3 inline-block h-9 min-h-0 w-24 py-0 align-middle font-sans text-sm">
              <option value="PvE">PvE</option>
              <option value="PvP">PvP</option>
            </select>
          ) : (
            <span> - {r.modo}</span>
          )}
        </h2>
        <button
          type="button"
          onClick={() => {
            setEditando(!editando);
            setAlvo(null);
          }}
          className={cn("btn min-h-10 px-4 text-xs", editando ? "btn-primary" : "btn-ghost")}
        >
          {editando ? <Check className="h-4 w-4" aria-hidden /> : <Pencil className="h-4 w-4" aria-hidden />} {editando ? "Concluir" : "Editar rotação"}
        </button>
      </div>

      {editando ? (
        <label className="mb-6 block">
          <span className="sr-only">Explicação da rotação</span>
          <textarea
            value={r.texto}
            onChange={(e) => mudar({ texto: e.target.value.slice(0, MAX_TEXTO) })}
            rows={3}
            placeholder="Explique a rotação e as teclas. Ex.: o que vai na macro, o que você segura e o que você aperta."
            className="input min-h-24 py-2 text-sm"
          />
          <span className="mt-1 block text-right text-[11px] text-dim">
            {r.texto.length}/{MAX_TEXTO}
          </span>
        </label>
      ) : r.texto.trim() ? (
        <p className="mb-6 whitespace-pre-line text-sm leading-relaxed text-fog">{r.texto}</p>
      ) : null}

      {!editando && !temAlgo ? (
        <p className="text-sm text-fog">Nenhuma rotação montada neste build ainda. Use “Editar rotação” para montar a barra de skills, a macro e a prioridade.</p>
      ) : (
        <div className="space-y-8">
          <div>
            <Rotulo>Barra de skills</Rotulo>
            {editando && <p className="-mt-1 mb-3 text-xs text-dim">Clique num espaço para pôr uma habilidade. Clique no número da barra para marcar quem usa: você segura, você aperta ou a macro dispara.</p>}
            <div className="relative overflow-x-auto pb-1" data-lenis-prevent>
              <div className="grid min-w-[34rem] max-w-[60rem] grid-cols-[repeat(8,minmax(0,1fr))_0.5rem_repeat(4,minmax(0,1fr))_1rem] gap-1.5">
                {[3, 2, 1, 0].flatMap((l) =>
                  linhaDaBarra(
                    (c) => slot(l, c),
                    <span key={`l${l}`} className="grid place-items-center text-[10px] text-dim" aria-hidden>
                      {l}
                    </span>,
                    `l${l}`,
                  ),
                )}
                {linhaDaBarra(numero, <span key="n-fim" aria-hidden />, "n")}
              </div>
            </div>
            <ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[11px] text-fog">
              {(Object.keys(MARCAS) as Exclude<Marca, "">[]).map((k) => (
                <li key={k} className="flex items-center gap-1.5">
                  <span className={cn("h-2.5 w-2.5 rounded-sm border", MARCAS[k].ponto)} aria-hidden />
                  {MARCAS[k].nome}
                </li>
              ))}
            </ul>
            {alvo?.tipo === "barra" && <div className="mt-4">{seletor}</div>}
          </div>

          {(editando || r.macro.length > 0) && (
            <div>
              <Rotulo>Macro no jogo</Rotulo>
              <ol className="flex items-stretch overflow-x-auto pb-1" data-lenis-prevent>
                {r.macro.map((p, i) => {
                  const h = porId.get(p.id);
                  return (
                    <li key={i} className="flex shrink-0 items-center">
                      {i > 0 && <span className="w-5 border-t border-dashed border-tide sm:w-8" aria-hidden />}
                      <div className="flex w-40 flex-col items-center gap-1.5 rounded-md border border-rune/50 bg-night/50 px-3 py-3 text-center sm:w-44">
                        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Passo {String(i + 1).padStart(2, "0")}</span>
                        {editando ? (
                          <button type="button" onClick={() => setAlvo({ tipo: "macro", i })} aria-label={`Trocar a habilidade do passo ${i + 1}`} className="rounded hover:ring-2 hover:ring-gold">
                            <IconeHab h={h} size={40} />
                          </button>
                        ) : (
                          <IconeHab h={h} size={40} />
                        )}
                        {editando ? (
                          <label className="flex items-center gap-1 text-[11px] text-dim">
                            Botão
                            <select value={p.botao} onChange={(e) => mudar({ macro: r.macro.map((x, j) => (j === i ? { ...x, botao: Number(e.target.value) } : x)) })} className="input h-7 min-h-0 w-16 px-1 py-0 text-xs" aria-label={`Botão do passo ${i + 1}`}>
                              <option value={0}>Skill</option>
                              {colunas.map((c) => (
                                <option key={c} value={c + 1}>
                                  {c + 1}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <span className="text-[11px] text-aurora">{p.botao ? `Botão ${p.botao}` : "Skill"}</span>
                        )}
                        <span className="text-sm text-mist">{h?.nome ?? "—"}</span>
                        {editando ? (
                          <label className="flex items-center gap-1 text-[11px] text-dim">
                            Atraso
                            <input
                              type="number"
                              min={0}
                              max={MAX_ATRASO}
                              value={p.atraso}
                              onChange={(e) => mudar({ macro: r.macro.map((x, j) => (j === i ? { ...x, atraso: Math.max(0, Math.min(MAX_ATRASO, Math.round(Number(e.target.value) || 0))) } : x)) })}
                              className="input h-7 min-h-0 w-16 px-1 py-0 text-xs"
                              aria-label={`Atraso do passo ${i + 1} em ms`}
                            />
                            ms
                          </label>
                        ) : (
                          <span className="text-[11px] text-dim">
                            Atraso <span className="font-mono text-ember">{p.atraso}</span> ms
                          </span>
                        )}
                        {editando && (
                          <span className="flex gap-1">
                            <button type="button" onClick={() => mudar({ macro: mover(r.macro, i, -1) })} disabled={i === 0} className="btn btn-ghost min-h-7 px-1.5 disabled:opacity-30" aria-label={`Passo ${i + 1} para trás`}>
                              <ArrowUp className="h-3.5 w-3.5 -rotate-90" aria-hidden />
                            </button>
                            <button type="button" onClick={() => mudar({ macro: r.macro.filter((_, j) => j !== i) })} className="btn btn-ghost min-h-7 px-1.5" aria-label={`Tirar o passo ${i + 1}`}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button type="button" onClick={() => mudar({ macro: mover(r.macro, i, 1) })} disabled={i === r.macro.length - 1} className="btn btn-ghost min-h-7 px-1.5 disabled:opacity-30" aria-label={`Passo ${i + 1} para frente`}>
                              <ArrowDown className="h-3.5 w-3.5 -rotate-90" aria-hidden />
                            </button>
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
                {editando && r.macro.length < MAX_PASSOS && (
                  <li className="flex shrink-0 items-center">
                    {r.macro.length > 0 && <span className="w-5 border-t border-dashed border-tide sm:w-8" aria-hidden />}
                    <button type="button" onClick={() => setAlvo({ tipo: "macro", i: r.macro.length })} className="grid h-full min-h-32 w-40 place-items-center rounded-md border border-dashed border-tide/70 text-xs text-fog hover:border-gold hover:text-mist sm:w-44">
                      <span className="flex items-center gap-1.5">
                        <Plus className="h-4 w-4" aria-hidden /> Passo
                      </span>
                    </button>
                  </li>
                )}
              </ol>
              {alvo?.tipo === "macro" && <div className="mt-4">{seletor}</div>}
            </div>
          )}

          {(editando || r.prioridade.length > 0) && (
            <div>
              <Rotulo>Prioridade de skills</Rotulo>
              <ol className={editando ? "space-y-2" : "space-y-1.5"}>
                {r.prioridade.map((x, i) => {
                  const h = porId.get(x.id);
                  return (
                    <li key={i} className={cn("text-sm", editando ? "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-tide/30 pb-2" : "flex flex-wrap items-baseline gap-x-2")}>
                      <span className="w-6 text-right font-mono text-xs text-rune">{i + 1}.</span>
                      <span className={cn("flex min-w-0 items-center gap-2", !editando && "contents")}>
                        {editando && <IconeHab h={h} size={24} />}
                        <span className="truncate font-medium text-mist">{h?.nome ?? "—"}</span>
                      </span>
                      {editando ? (
                        <>
                          <span className="flex">
                            <button type="button" onClick={() => mudar({ prioridade: mover(r.prioridade, i, -1) })} disabled={i === 0} className="btn btn-ghost min-h-8 px-1.5 disabled:opacity-30" aria-label={`Subir ${h?.nome ?? ""}`}>
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button type="button" onClick={() => mudar({ prioridade: mover(r.prioridade, i, 1) })} disabled={i === r.prioridade.length - 1} className="btn btn-ghost min-h-8 px-1.5 disabled:opacity-30" aria-label={`Descer ${h?.nome ?? ""}`}>
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button type="button" onClick={() => mudar({ prioridade: r.prioridade.filter((_, j) => j !== i) })} className="btn btn-ghost min-h-8 px-1.5" aria-label={`Tirar ${h?.nome ?? ""} da lista`}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </span>
                          <input
                            value={x.nota}
                            onChange={(e) => mudar({ prioridade: r.prioridade.map((y, j) => (j === i ? { ...y, nota: e.target.value.slice(0, MAX_NOTA) } : y)) })}
                            placeholder="Nota (opcional), ex.: buff, usar no início"
                            aria-label={`Nota de ${h?.nome ?? "habilidade"}`}
                            className="input col-span-2 col-start-2 h-8 min-h-0 py-0 text-xs sm:max-w-md"
                          />
                        </>
                      ) : (
                        x.nota && <span className="text-xs text-dim">{x.nota}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {editando && r.prioridade.length < MAX_PRIORIDADE && alvo?.tipo !== "prioridade" && (
                <button type="button" onClick={() => setAlvo({ tipo: "prioridade" })} className="btn btn-ghost mt-3 min-h-9 px-3 text-xs">
                  <Plus className="h-4 w-4" aria-hidden /> Adicionar habilidade
                </button>
              )}
              {alvo?.tipo === "prioridade" && <div className="mt-4">{seletor}</div>}
            </div>
          )}

          {editando && temAlgo && (
            <button type="button" onClick={() => onMudar(rotacaoVazia())} className="btn btn-ghost min-h-9 px-3 text-xs text-danger">
              <Trash2 className="h-4 w-4" aria-hidden /> Limpar a rotação
            </button>
          )}
        </div>
      )}
    </section>
  );
}
