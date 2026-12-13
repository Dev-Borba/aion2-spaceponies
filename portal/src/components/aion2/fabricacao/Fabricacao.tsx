"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ClipboardPaste, Hammer, Loader2, Package, Pencil, Plus, RotateCcw, Search, Trash2, Upload, X } from "lucide-react";
import { chave, juntarCategoria, lerReceitasTexto, LOTE_MAX, numeroBR, ordemCategoria, partesCategoria, planejar, PROFISSOES, RECEITA_LIMITES as L, type Plano, type Receita } from "@/lib/aion2/fabricacao";
import { cn } from "@/lib/cn";

/* ───────── Dados ───────── */

type Dados = { receitas: Receita[]; icones: Record<string, string>; staff: boolean; loggedIn: boolean };

function useReceitas() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => {
    fetch("/api/aion2/receitas", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error ?? "Não consegui carregar as receitas.");
        setDados({ ...d, icones: d?.icones ?? {} });
        setErro(null);
      })
      .catch((e) => setErro((e as Error).message));
  }, []);
  useEffect(carregar, [carregar]);
  return { dados, erro, carregar };
}

/* ───────── Ícones ───────── */

const IconesCtx = createContext<{ icones: Record<string, string>; editar: boolean; recarregar: () => void }>({ icones: {}, editar: false, recarregar: () => {} });

const TAMANHO = { sm: "h-7 w-7", md: "h-10 w-10", lg: "h-16 w-16" } as const;

/** Ícone do item (enviado pela staff ou oficial), com a quantidade no canto como no jogo. A staff clica para trocar. */
function IconeItem({ nome, tamanho = "md", qtd }: { nome: string; tamanho?: keyof typeof TAMANHO; qtd?: number }) {
  const { icones, editar, recarregar } = useContext(IconesCtx);
  const [enviando, setEnviando] = useState(false);
  const url = icones[chave(nome)];
  const corpo = (
    <span className={cn("relative block shrink-0 overflow-hidden border border-tide/70 bg-night", TAMANHO[tamanho])}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <Package className="absolute inset-0 m-auto h-1/2 w-1/2 text-dim/50" aria-hidden />
      )}
      {qtd != null && <span className="absolute right-0 bottom-0 bg-abyss/85 px-1 font-mono text-[10px] leading-4 tabular-nums text-mist">{numeroBR(qtd)}</span>}
      {enviando && (
        <span className="absolute inset-0 grid place-items-center bg-abyss/70">
          <Loader2 className="h-4 w-4 animate-spin text-mist" aria-hidden />
        </span>
      )}
    </span>
  );
  if (!editar) return corpo;

  const enviar = async (f: File) => {
    if (f.size > 2 * 1024 * 1024) return window.alert("Imagem grande demais (máximo 2 MB).");
    setEnviando(true);
    try {
      const res = await fetch(`/api/aion2/icones/${encodeURIComponent(chave(nome))}?nome=${encodeURIComponent(nome)}`, { method: "PUT", headers: { "Content-Type": f.type || "application/octet-stream" }, body: f });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Não consegui enviar o ícone.");
      recarregar();
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <label className="group relative block shrink-0 cursor-pointer" title={`Trocar o ícone de ${nome}`}>
      {corpo}
      <span className="pointer-events-none absolute inset-0 hidden place-items-center bg-abyss/60 group-hover:grid group-focus-within:grid" aria-hidden>
        <Upload className="h-4 w-4 text-mist" />
      </span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label={`Trocar o ícone de ${nome}`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) enviar(f);
        }}
      />
    </label>
  );
}

const ordenar = (xs: Receita[]) =>
  [...xs].sort((a, b) => {
    const [pa, sa] = ordemCategoria(a.categoria);
    const [pb, sb] = ordemCategoria(b.categoria);
    return pa - pb || sa - sb || (a.categoria || "~").localeCompare(b.categoria || "~", "pt-BR") || a.produto.localeCompare(b.produto, "pt-BR");
  });

/** Profissão + subcategoria das abas do jogo; "Outra…" deixa escrever uma categoria livre. */
function CategoriaCampo({ valor, onMudar }: { valor: string; onMudar: (v: string) => void }) {
  const { profissao, sub } = partesCategoria(valor);
  const outra = !!valor && !profissao;
  const prof = PROFISSOES.find((p) => p.nome === profissao);
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className="text-sm text-mist">Profissão</span>
        <select value={outra ? "__outra" : profissao} onChange={(e) => onMudar(e.target.value === "__outra" ? "Outra" : juntarCategoria(e.target.value, ""))} className="input mt-1">
          <option value="">Sem profissão</option>
          {PROFISSOES.map((p) => (
            <option key={p.nome} value={p.nome}>
              {p.nome}
            </option>
          ))}
          <option value="__outra">Outra…</option>
        </select>
      </label>
      {outra ? (
        <label className="block">
          <span className="text-sm text-mist">Qual categoria</span>
          <input value={valor} onChange={(e) => onMudar(e.target.value.slice(0, L.categoria))} className="input mt-1" />
        </label>
      ) : (
        <label className="block">
          <span className="text-sm text-mist">Subcategoria</span>
          <select value={sub} onChange={(e) => onMudar(juntarCategoria(profissao, e.target.value))} disabled={!prof} className="input mt-1 disabled:opacity-50">
            <option value="">{prof ? "Nenhuma" : "—"}</option>
            {prof?.subs.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function Estado({ dados, erro }: { dados: Dados | null; erro: string | null }) {
  if (erro) return <p role="alert" className="text-sm text-danger">{erro}</p>;
  if (!dados)
    return (
      <p className="flex items-center gap-2 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando receitas…
      </p>
    );
  return null;
}

function SemReceitas() {
  return (
    <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">
      A staff ainda não cadastrou receitas. Elas aparecem aqui assim que forem cadastradas em{" "}
      <Link href="/aion2/tools/receitas" className="text-ember hover:underline">
        Receitas
      </Link>
      .
    </p>
  );
}

function EscolherReceita({ receitas, valor, onMudar, rotulo }: { receitas: Receita[]; valor: string; onMudar: (id: string) => void; rotulo: string }) {
  const grupos = useMemo(() => {
    const m = new Map<string, Receita[]>();
    for (const r of ordenar(receitas)) m.set(r.categoria || "Sem categoria", [...(m.get(r.categoria || "Sem categoria") ?? []), r]);
    return [...m];
  }, [receitas]);
  return (
    <select value={valor} onChange={(e) => onMudar(e.target.value)} aria-label={rotulo} className="input">
      <option value="">Escolha o item…</option>
      {grupos.map(([g, xs]) => (
        <optgroup key={g} label={g}>
          {xs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.produto}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Quantidade({ valor, onMudar, rotulo, className }: { valor: number; onMudar: (n: number) => void; rotulo: string; className?: string }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={L.quantidade}
      value={Number.isFinite(valor) ? valor : 0}
      onChange={(e) => onMudar(Math.max(0, Math.min(L.quantidade, Math.floor(Number(e.target.value) || 0))))}
      aria-label={rotulo}
      className={cn("input font-mono tabular-nums", className)}
    />
  );
}

/* ───────── Resultado ───────── */

function Resultado({ plano, mostrarEtapas = true }: { plano: Plano; mostrarEtapas?: boolean }) {
  const fabricacoes = plano.etapas.reduce((s, e) => s + e.fabricacoes, 0);
  return (
    <div className="space-y-8">
      <dl className="grid gap-px bg-tide/40 sm:grid-cols-3">
        {[
          ["Fabricações", numeroBR(fabricacoes)],
          ["Materiais básicos", numeroBR(plano.materiais.length)],
          ["Taxa total", plano.taxaTotal ? `${numeroBR(plano.taxaTotal)} Kinah` : "—"],
        ].map(([k, v]) => (
          <div key={k} className="bg-abyss p-4">
            <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{k}</dt>
            <dd className="mt-1 font-display text-2xl text-mist">{v}</dd>
          </div>
        ))}
      </dl>

      {plano.ciclos.length > 0 && (
        <p className="border border-gold/40 bg-gold/5 px-4 py-3 text-sm text-mist">
          As receitas de {plano.ciclos.join(", ")} dependem uma da outra. Esses itens foram contados como material básico.
        </p>
      )}

      {mostrarEtapas && plano.etapas.length > 0 && (
        <section aria-labelledby="fb-etapas">
          <h2 id="fb-etapas" className="mb-3 font-display text-2xl text-mist">Etapas</h2>
          <ol className="space-y-3">
            {plano.etapas.map((e, i) => (
              <li key={e.receita.id} className="border border-tide/50 bg-night/30 p-4" style={{ marginLeft: `${Math.min(e.nivel, 4) * 0.75}rem` }}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm text-mist">
                    <span className="font-mono text-xs text-rune">{i + 1}.</span>
                    <IconeItem nome={e.receita.produto} tamanho="sm" />
                    <span>
                      Fabricar <strong>{e.receita.produto}</strong> {numeroBR(e.fabricacoes)}×
                    </span>
                  </p>
                  <p className="text-xs text-dim">
                    sai {numeroBR(e.fabricacoes * e.receita.rende)}
                    {e.sobra > 0 && <span className="text-gold"> · sobra {numeroBR(e.sobra)}</span>}
                    {e.taxa > 0 && ` · ${numeroBR(e.taxa)} Kinah`}
                  </p>
                </div>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {e.ingredientes.map((x) => (
                    <li key={x.nome} className={cn("flex items-center gap-2 border py-1 pr-2 pl-1 text-xs", x.temReceita ? "border-rune/50 text-mist" : "border-tide/60 text-fog")}>
                      <IconeItem nome={x.nome} tamanho="sm" />
                      {x.nome} <span className="font-mono tabular-nums text-ember">×{numeroBR(x.quantidade)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-dim">Materiais com borda roxa também são fabricados e têm a etapa deles antes.</p>
        </section>
      )}

      <section aria-labelledby="fb-mat">
        <h2 id="fb-mat" className="mb-3 font-display text-2xl text-mist">Materiais básicos</h2>
        {plano.materiais.length ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-tide text-xs text-dim">
              <tr>
                <th scope="col" className="py-2 pr-3 font-normal">Material</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">Precisa</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">Tem</th>
                <th scope="col" className="py-2 text-right font-normal">Falta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tide/30">
              {plano.materiais.map((m) => (
                <tr key={m.nome}>
                  <th scope="row" className="py-1.5 pr-3 font-normal text-fog">
                    <span className="flex items-center gap-2">
                      <IconeItem nome={m.nome} tamanho="sm" />
                      {m.nome}
                    </span>
                  </th>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-mist">{numeroBR(m.precisa)}</td>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-dim">{m.tem ? numeroBR(m.tem) : "—"}</td>
                  <td className={cn("py-1.5 text-right font-mono tabular-nums", m.falta ? "text-ember" : "text-lime")}>{m.falta ? numeroBR(m.falta) : "ok"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-fog">Você já tem tudo o que precisa.</p>
        )}
      </section>
    </div>
  );
}

/* ───────── Crafting Calculator ───────── */

export function CraftingCalculator({ inicial }: { inicial: { r?: string; q?: string } }) {
  const { dados, erro, carregar } = useReceitas();
  const [id, setId] = useState(inicial.r ?? "");
  const [qtd, setQtd] = useState(() => Math.max(1, Math.min(L.quantidade, Math.floor(Number(inicial.q) || 1))));
  const receita = dados?.receitas.find((r) => r.id === id);

  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.delete("r");
    u.searchParams.delete("q");
    if (receita) {
      u.searchParams.set("r", receita.id);
      u.searchParams.set("q", String(qtd));
    }
    window.history.replaceState(null, "", u.pathname + u.search);
  }, [receita, qtd]);

  const plano = useMemo(() => (dados && receita && qtd > 0 ? planejar(dados.receitas, [{ produto: receita.produto, quantidade: qtd }]) : null), [dados, receita, qtd]);

  return (
    <IconesCtx.Provider value={{ icones: dados?.icones ?? {}, editar: false, recarregar: carregar }}>
    <div className="space-y-8">
      <Estado dados={dados} erro={erro} />
      {dados && !dados.receitas.length && <SemReceitas />}
      {dados && dados.receitas.length > 0 && (
        <>
          <div className="grid gap-3 border border-tide/60 bg-night/40 p-4 sm:grid-cols-[1fr_9rem]">
            <label className="block">
              <span className="text-sm font-medium text-mist">O que você quer fabricar</span>
              <span className="mt-1.5 block">
                <EscolherReceita receitas={dados.receitas} valor={id} onMudar={setId} rotulo="Item para fabricar" />
              </span>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-mist">Quantidade</span>
              <Quantidade valor={qtd} onMudar={setQtd} rotulo="Quantidade" className="mt-1.5" />
            </label>
            {receita?.nota && <p className="text-xs text-fog sm:col-span-2">{receita.nota}</p>}
          </div>
          {plano ? <Resultado plano={plano} /> : <p className="text-sm text-fog">Escolha um item para ver as etapas, os materiais e a taxa.</p>}
        </>
      )}
    </div>
    </IconesCtx.Provider>
  );
}

/* ───────── Calculadora de materiais ───────── */

type Objetivo = { id: string; qtd: number };
const CHAVE_MAT = "mabel_materiais";

export function CalculadoraMateriais() {
  const { dados, erro, carregar } = useReceitas();
  const [objetivos, setObjetivos] = useState<Objetivo[]>([{ id: "", qtd: 1 }]);
  const [estoque, setEstoque] = useState<Record<string, number>>({});
  const [lido, setLido] = useState(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CHAVE_MAT) ?? "null");
      if (v && Array.isArray(v.objetivos)) {
        setObjetivos(v.objetivos.filter((o: Objetivo) => typeof o?.id === "string" && Number.isFinite(o?.qtd)).slice(0, 20));
        if (v.estoque && typeof v.estoque === "object") setEstoque(Object.fromEntries(Object.entries(v.estoque).filter(([, n]) => Number.isFinite(n)).slice(0, 300)) as Record<string, number>);
      }
    } catch {
      /* ignora o que estiver salvo errado */
    }
    setLido(true);
  }, []);
  useEffect(() => {
    if (!lido) return;
    try {
      localStorage.setItem(CHAVE_MAT, JSON.stringify({ objetivos, estoque }));
    } catch {
      /* sem espaço: só não salva */
    }
  }, [objetivos, estoque, lido]);

  const receitas = useMemo(() => dados?.receitas ?? [], [dados]);
  const alvos = objetivos.flatMap((o) => {
    const r = receitas.find((x) => x.id === o.id);
    return r && o.qtd > 0 ? [{ produto: r.produto, quantidade: o.qtd }] : [];
  });
  // Tudo o que aparece no caminho (sem contar o que você tem), para perguntar quanto você já tem de cada um.
  const envolvidos = useMemo(() => {
    const p = planejar(receitas, alvos);
    const nomes = new Map<string, string>();
    for (const e of p.etapas) {
      if (!alvos.some((a) => chave(a.produto) === chave(e.receita.produto))) nomes.set(chave(e.receita.produto), e.receita.produto);
      for (const i of e.ingredientes) nomes.set(chave(i.nome), i.nome);
    }
    return [...nomes.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [receitas, JSON.stringify(alvos)]); // eslint-disable-line react-hooks/exhaustive-deps
  const plano = useMemo(() => (alvos.length ? planejar(receitas, alvos, estoque) : null), [receitas, JSON.stringify(alvos), estoque]); // eslint-disable-line react-hooks/exhaustive-deps
  const comReceita = new Set(receitas.map((r) => chave(r.produto)));

  return (
    <IconesCtx.Provider value={{ icones: dados?.icones ?? {}, editar: false, recarregar: carregar }}>
    <div className="space-y-8">
      <Estado dados={dados} erro={erro} />
      {dados && !dados.receitas.length && <SemReceitas />}
      {dados && dados.receitas.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-8">
            <section aria-labelledby="cm-obj" className="space-y-3">
              <h2 id="cm-obj" className="font-display text-2xl text-mist">Objetivo</h2>
              <ul className="space-y-2">
                {objetivos.map((o, i) => (
                  <li key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] gap-2">
                    <EscolherReceita receitas={receitas} valor={o.id} onMudar={(id) => setObjetivos((xs) => xs.map((x, j) => (j === i ? { ...x, id } : x)))} rotulo={`Item ${i + 1}`} />
                    <Quantidade valor={o.qtd} onMudar={(qtd) => setObjetivos((xs) => xs.map((x, j) => (j === i ? { ...x, qtd } : x)))} rotulo={`Quantidade do item ${i + 1}`} />
                    <button type="button" onClick={() => setObjetivos((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [{ id: "", qtd: 1 }]))} className="btn btn-ghost min-h-11 px-2" aria-label={`Tirar o item ${i + 1}`}>
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {objetivos.length < 20 && (
                  <button type="button" onClick={() => setObjetivos((xs) => [...xs, { id: "", qtd: 1 }])} className="btn btn-ghost min-h-10 px-3 text-xs">
                    <Plus className="h-4 w-4" aria-hidden /> Outro item
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setObjetivos([{ id: "", qtd: 1 }]);
                    setEstoque({});
                  }}
                  className="btn btn-ghost min-h-10 px-3 text-xs"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden /> Limpar tudo
                </button>
              </div>
            </section>

            {envolvidos.length > 0 && (
              <section aria-labelledby="cm-tenho" className="space-y-3">
                <h2 id="cm-tenho" className="font-display text-2xl text-mist">Já tenho</h2>
                <p className="text-sm text-fog">Coloque o que você já tem. Itens fabricados que você já tiver diminuem os materiais deles também.</p>
                <ul className="grid gap-2">
                  {envolvidos.map((n) => (
                    <li key={n} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 border-b border-tide/30 pb-2">
                      <span className={cn("flex min-w-0 items-center gap-2 text-sm", comReceita.has(chave(n)) ? "text-mist" : "text-fog")} title={n}>
                        <IconeItem nome={n} tamanho="sm" />
                        <span className="truncate">{n}</span>
                        {comReceita.has(chave(n)) && <Hammer className="ml-1.5 inline h-3 w-3 text-rune" aria-label="fabricado" />}
                      </span>
                      <Quantidade valor={estoque[n] ?? 0} onMudar={(v) => setEstoque((e) => ({ ...e, [n]: v }))} rotulo={`Quanto tenho de ${n}`} className="h-9 min-h-0 py-0" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <div>{plano ? <Resultado plano={plano} /> : <p className="text-sm text-fog">Escolha o que você quer fabricar para ver o total de materiais.</p>}</div>
        </div>
      )}
      {dados && dados.receitas.length > 0 && <p className="text-xs text-dim">O objetivo e o que você tem ficam salvos só neste navegador.</p>}
    </div>
    </IconesCtx.Provider>
  );
}

/* ───────── Receitas (todos leem, a staff edita) ───────── */

type Form = { produto: string; categoria: string; rende: number; taxa: number; nota: string; ingredientes: { nome: string; quantidade: number }[] };
const formVazio = (): Form => ({ produto: "", categoria: "", rende: 1, taxa: 0, nota: "", ingredientes: [{ nome: "", quantidade: 1 }] });

function Editor({ inicial, id, nomes, onSalvo, onCancelar }: { inicial: Form; id: string | null; nomes: string[]; onSalvo: () => void; onCancelar: () => void }) {
  const [f, setF] = useState<Form>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const mudar = (v: Partial<Form>) => setF((x) => ({ ...x, ...v }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch(id ? `/api/aion2/receitas/${id}` : "/api/aion2/receitas", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, ingredientes: f.ingredientes.filter((i) => i.nome.trim()) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error ?? "Não consegui salvar.");
      onSalvo();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={salvar} className="space-y-4 border border-gold/40 bg-night/60 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-mist">{id ? "Editar receita" : "Nova receita"}</h2>
        <button type="button" onClick={onCancelar} className="btn btn-ghost min-h-9 px-2" aria-label="Fechar">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <datalist id="rc-nomes">
        {nomes.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm text-mist">Item fabricado</span>
          <input value={f.produto} onChange={(e) => mudar({ produto: e.target.value.slice(0, L.nome) })} list="rc-nomes" required className="input mt-1" />
        </label>
        <CategoriaCampo valor={f.categoria} onMudar={(categoria) => mudar({ categoria })} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm text-mist">Rende</span>
            <Quantidade valor={f.rende} onMudar={(rende) => mudar({ rende })} rotulo="Quantos saem por fabricação" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-sm text-mist">Taxa (Kinah)</span>
            <input type="number" inputMode="numeric" min={0} max={L.taxa} value={f.taxa} onChange={(e) => mudar({ taxa: Math.max(0, Math.min(L.taxa, Math.floor(Number(e.target.value) || 0))) })} className="input mt-1 font-mono tabular-nums" />
          </label>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm text-mist">Materiais por fabricação</legend>
        {f.ingredientes.map((i, n) => (
          <div key={n} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] gap-2">
            <input value={i.nome} onChange={(e) => mudar({ ingredientes: f.ingredientes.map((x, j) => (j === n ? { ...x, nome: e.target.value.slice(0, L.nome) } : x)) })} list="rc-nomes" placeholder="Material" aria-label={`Material ${n + 1}`} className="input" />
            <Quantidade valor={i.quantidade} onMudar={(q) => mudar({ ingredientes: f.ingredientes.map((x, j) => (j === n ? { ...x, quantidade: q } : x)) })} rotulo={`Quantidade do material ${n + 1}`} />
            <button type="button" onClick={() => mudar({ ingredientes: f.ingredientes.length > 1 ? f.ingredientes.filter((_, j) => j !== n) : [{ nome: "", quantidade: 1 }] })} className="btn btn-ghost min-h-11 px-2" aria-label={`Tirar o material ${n + 1}`}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
        {f.ingredientes.length < L.ingredientes && (
          <button type="button" onClick={() => mudar({ ingredientes: [...f.ingredientes, { nome: "", quantidade: 1 }] })} className="btn btn-ghost min-h-9 px-3 text-xs">
            <Plus className="h-4 w-4" aria-hidden /> Material
          </button>
        )}
        <p className="text-xs text-dim">Se um material também tiver receita cadastrada, as calculadoras contam a fabricação dele.</p>
      </fieldset>

      <label className="block">
        <span className="text-sm text-mist">Observação (opcional)</span>
        <textarea value={f.nota} onChange={(e) => mudar({ nota: e.target.value.slice(0, L.nota) })} rows={2} placeholder="Ex.: onde fabricar, requisito de profissão" className="input mt-1 min-h-16 py-2 text-sm" />
      </label>

      {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={salvando} className="btn btn-primary min-h-11 px-4 disabled:opacity-50">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Hammer className="h-4 w-4" aria-hidden />} Salvar receita
        </button>
        <button type="button" onClick={onCancelar} className="btn btn-ghost min-h-11 px-4">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ───────── Várias receitas de uma vez (staff) ───────── */

const EXEMPLO = `Espada de Ferro | Lingote de ferro x3, Couro x2 | rende 1 | taxa 1.500 | categoria Armaria / Espada Longa
Lingote de ferro | Minério de ferro x5, Carvão x2 | rende 2 | categoria Armaria / Material`;

type ResultadoLote = { criadas: number; substituidas: number; puladas: string[]; erros: { produto: string; erro: string }[] };

function ColarReceitas({ existentes, categoriaInicial, onCancelar, onFeito }: { existentes: Set<string>; categoriaInicial: string; onCancelar: () => void; onFeito: (msg: string) => void }) {
  const [texto, setTexto] = useState("");
  const [substituir, setSubstituir] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoLote | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [padrao, setPadrao] = useState(categoriaInicial);
  const lido = useMemo(() => {
    const l = lerReceitasTexto(texto);
    return { ...l, receitas: l.receitas.map((r) => (r.categoria ? r : { ...r, categoria: padrao })) };
  }, [texto, padrao]);
  const jaExistem = lido.receitas.filter((r) => existentes.has(chave(r.produto))).length;
  const vaoEntrar = substituir ? lido.receitas.length : lido.receitas.length - jaExistem;

  const enviar = async () => {
    setErro(null);
    setResultado(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/aion2/receitas/lote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ substituir, receitas: lido.receitas.map(({ linha: _l, ...r }) => r) }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Não consegui cadastrar.");
      const out = d as ResultadoLote;
      const partes = [out.criadas && `${out.criadas} nova${out.criadas > 1 ? "s" : ""}`, out.substituidas && `${out.substituidas} substituída${out.substituidas > 1 ? "s" : ""}`, out.puladas.length && `${out.puladas.length} pulada${out.puladas.length > 1 ? "s" : ""} (já existia${out.puladas.length > 1 ? "m" : ""})`].filter(Boolean);
      if (out.erros.length) setResultado(out);
      else {
        onFeito(`Receitas cadastradas: ${partes.join(", ") || "nenhuma mudança"}.`);
        return;
      }
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="space-y-4 border border-gold/40 bg-night/60 p-4 sm:p-5" aria-labelledby="colar-titulo">
      <div className="flex items-center justify-between gap-3">
        <h2 id="colar-titulo" className="font-display text-xl text-mist">Colar várias receitas</h2>
        <button type="button" onClick={onCancelar} className="btn btn-ghost min-h-9 px-2" aria-label="Fechar">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div className="space-y-1 text-xs text-fog">
        <p>Uma receita por linha, com as partes separadas por <code className="text-mist">|</code>. Primeiro o item, depois os materiais (separados por vírgula, com a quantidade como <code className="text-mist">x3</code>). Rende, taxa, categoria e nota são opcionais. Linhas começadas por <code className="text-mist">#</code> são ignoradas.</p>
        <pre className="overflow-x-auto border border-tide/60 bg-abyss px-3 py-2 font-mono text-[11px] leading-relaxed text-mist">{EXEMPLO}</pre>
      </div>
      <div className="space-y-1">
        <p className="text-xs text-fog">Categoria das linhas que não disserem a delas:</p>
        <div className="max-w-md">
          <CategoriaCampo valor={padrao} onMudar={setPadrao} />
        </div>
      </div>
      <label className="block space-y-1">
        <span className="text-sm text-mist">Texto</span>
        <textarea value={texto} onChange={(e) => { setTexto(e.target.value.slice(0, 60_000)); setResultado(null); }} rows={8} spellCheck={false} placeholder={EXEMPLO} className="input min-h-40 font-mono text-xs leading-relaxed" />
      </label>

      {texto.trim() && (
        <div className="space-y-2 text-sm" aria-live="polite">
          <p className="text-fog">
            <span className="text-mist">{lido.receitas.length}</span> receita{lido.receitas.length === 1 ? "" : "s"} lida{lido.receitas.length === 1 ? "" : "s"}
            {jaExistem > 0 && <> · {jaExistem} já {jaExistem === 1 ? "tem" : "têm"} receita cadastrada</>}
            {lido.erros.length > 0 && <> · <span className="text-danger">{lido.erros.length} linha{lido.erros.length === 1 ? "" : "s"} com problema</span></>}
          </p>
          {lido.erros.length > 0 && (
            <ul className="max-h-40 space-y-0.5 overflow-y-auto border border-danger/40 bg-danger/5 px-3 py-2 text-xs text-mist">
              {lido.erros.map((e) => (
                <li key={e.linha}>
                  <span className="font-mono text-danger">Linha {e.linha}:</span> {e.erro}
                </li>
              ))}
            </ul>
          )}
          {lido.receitas.length > 0 && (
            <details className="text-xs text-fog">
              <summary className="cursor-pointer text-mist">Ver como ficou</summary>
              <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                {lido.receitas.map((r) => (
                  <li key={r.linha}>
                    <span className={cn(existentes.has(chave(r.produto)) ? "text-gold" : "text-mist")}>{r.produto}</span>
                    {" ← "}
                    {r.ingredientes.map((i) => `${i.nome} ×${numeroBR(i.quantidade)}`).join(", ")}
                    {[r.rende !== 1 && `rende ${numeroBR(r.rende)}`, r.taxa > 0 && `${numeroBR(r.taxa)} Kinah`, r.categoria].filter(Boolean).map((x) => ` · ${x}`).join("")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {jaExistem > 0 && (
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fog">
              <legend className="sr-only">Quando o item já tiver receita</legend>
              <span>Quando o item já tiver receita:</span>
              <label className="flex items-center gap-1.5"><input type="radio" checked={!substituir} onChange={() => setSubstituir(false)} /> manter a que existe</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={substituir} onChange={() => setSubstituir(true)} /> substituir</label>
            </fieldset>
          )}
          {lido.receitas.length >= LOTE_MAX && <p className="text-xs text-fog">No máximo {LOTE_MAX} receitas por vez.</p>}
        </div>
      )}

      {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      {resultado && (
        <div role="alert" className="space-y-1 border border-danger/40 bg-danger/5 px-3 py-2 text-xs text-mist">
          <p>
            {resultado.criadas} nova{resultado.criadas === 1 ? "" : "s"}, {resultado.substituidas} substituída{resultado.substituidas === 1 ? "" : "s"}, {resultado.puladas.length} pulada{resultado.puladas.length === 1 ? "" : "s"}. Estas não entraram:
          </p>
          <ul className="space-y-0.5">
            {resultado.erros.map((e, i) => (
              <li key={i}><span className="text-danger">{e.produto}:</span> {e.erro}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={enviar} disabled={enviando || vaoEntrar < 1} className="btn btn-primary min-h-11 px-4 disabled:opacity-50">
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ClipboardPaste className="h-4 w-4" aria-hidden />}
          {vaoEntrar < 1 ? "Cadastrar" : `Cadastrar ${vaoEntrar} receita${vaoEntrar === 1 ? "" : "s"}`}
        </button>
        <button type="button" onClick={onCancelar} className="btn btn-ghost min-h-11 px-4">Cancelar</button>
        {lido.erros.length > 0 && vaoEntrar > 0 && <span className="text-xs text-fog">As linhas com problema ficam de fora.</span>}
      </div>
    </section>
  );
}

export function ListaReceitas() {
  const { dados, erro, carregar } = useReceitas();
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<{ id: string | null; form: Form } | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [colando, setColando] = useState(false);
  const [prof, setProf] = useState(""); // "" = todas; "__outras" = fora das abas do jogo
  const [sub, setSub] = useState("");

  const receitas = useMemo(() => ordenar(dados?.receitas ?? []), [dados]);
  const comReceita = useMemo(() => new Set(receitas.map((r) => chave(r.produto))), [receitas]);
  const nomes = useMemo(() => [...new Set(receitas.flatMap((r) => [r.produto, ...r.ingredientes.map((i) => i.nome)]))].sort((a, b) => a.localeCompare(b, "pt-BR")), [receitas]);
  const b = chave(busca);
  const contagem = useMemo(() => {
    const porProf = new Map<string, number>();
    const porCat = new Map<string, number>();
    for (const r of receitas) {
      const c = partesCategoria(r.categoria);
      porProf.set(c.profissao, (porProf.get(c.profissao) ?? 0) + 1);
      if (c.profissao) porCat.set(juntarCategoria(c.profissao, c.sub), (porCat.get(juntarCategoria(c.profissao, c.sub)) ?? 0) + 1);
    }
    return { porProf, porCat };
  }, [receitas]);
  const profAtual = PROFISSOES.find((p) => p.nome === prof);
  const categoriaAtual = profAtual ? juntarCategoria(prof, sub) : "";
  const filtradas = receitas.filter((r) => {
    const c = partesCategoria(r.categoria);
    if (prof === "__outras" ? c.profissao !== "" : prof && c.profissao !== prof) return false;
    if (sub && c.sub !== sub) return false;
    return !b || chave(r.produto).includes(b) || r.ingredientes.some((i) => chave(i.nome).includes(b)) || chave(r.categoria).includes(b);
  });
  const grupos = useMemo(() => {
    const m = new Map<string, Receita[]>();
    for (const r of filtradas) {
      const c = partesCategoria(r.categoria);
      const g = c.profissao ? juntarCategoria(c.profissao, c.sub) : r.categoria || "Sem categoria";
      m.set(g, [...(m.get(g) ?? []), r]);
    }
    return [...m];
  }, [filtradas]);
  const abas = [
    { id: "", nome: "Todas", n: receitas.length },
    ...PROFISSOES.map((p) => ({ id: p.nome, nome: p.nome, n: contagem.porProf.get(p.nome) ?? 0 })),
    ...(contagem.porProf.get("") ? [{ id: "__outras", nome: "Outras", n: contagem.porProf.get("")! }] : []),
  ];

  const apagar = async (r: Receita) => {
    setAviso(null);
    const res = await fetch(`/api/aion2/receitas/${r.id}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setAviso(d?.error ?? "Não consegui apagar.");
      return;
    }
    setApagando(null);
    setAviso(`Receita de ${r.produto} apagada.`);
    carregar();
  };

  return (
    <IconesCtx.Provider value={{ icones: dados?.icones ?? {}, editar: !!dados?.staff, recarregar: carregar }}>
    <div className="space-y-6">
      <Estado dados={dados} erro={erro} />
      {dados && (
        <>
          <div className="space-y-3">
            <nav aria-label="Profissão" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <div className="flex min-w-max border-b border-tide/60">
                {abas.map((a) => {
                  const ativo = prof === a.id;
                  return (
                    <button key={a.id || "todas"} type="button" aria-pressed={ativo} onClick={() => { setProf(a.id); setSub(""); }} className={cn("relative px-4 pt-2 pb-3 font-display text-base transition-colors sm:px-6", ativo ? "text-mist" : "text-dim hover:text-fog")}>
                      {a.nome}
                      <span className="ml-1.5 font-mono text-[11px] tabular-nums text-dim">{a.n}</span>
                      {ativo && <span aria-hidden className="absolute inset-x-1 -bottom-px h-0.5 bg-gradient-to-r from-transparent via-rune to-transparent shadow-[0_0_14px_3px] shadow-rune/50" />}
                    </button>
                  );
                })}
              </div>
            </nav>
            {profAtual && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Subcategorias de ${profAtual.nome}`}>
                {["", ...profAtual.subs].map((x) => {
                  const n = x ? (contagem.porCat.get(juntarCategoria(profAtual.nome, x)) ?? 0) : (contagem.porProf.get(profAtual.nome) ?? 0);
                  const ativo = sub === x;
                  return (
                    <button key={x || "todos"} type="button" aria-pressed={ativo} onClick={() => setSub(x)} className={cn("min-h-9 border px-3 text-xs transition-colors", ativo ? "border-gold/70 bg-gold/10 text-mist" : n ? "border-tide/60 text-fog hover:text-mist" : "border-tide/40 text-dim hover:text-fog")}>
                      {x || "Todos"}
                      <span className="ml-1.5 font-mono tabular-nums text-dim">{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="relative block min-w-56 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
              <input value={busca} onChange={(e) => setBusca(e.target.value.slice(0, 40))} placeholder="Buscar item, material ou categoria" aria-label="Buscar receitas" className="input pl-9" />
            </label>
            {dados.staff && !editando && !colando && (
              <>
                <button type="button" onClick={() => setEditando({ id: null, form: { ...formVazio(), categoria: categoriaAtual } })} className="btn btn-primary min-h-11 px-4">
                  <Plus className="h-4 w-4" aria-hidden /> Nova receita
                </button>
                <button type="button" onClick={() => { setAviso(null); setColando(true); }} className="btn btn-ghost min-h-11 border border-tide/60 px-4">
                  <ClipboardPaste className="h-4 w-4" aria-hidden /> Colar várias
                </button>
              </>
            )}
          </div>
          {!dados.staff && (
            <p className="text-xs text-dim">
              Só a staff do site cadastra receitas.{" "}
              {!dados.loggedIn && (
                <Link href="/login" className="text-ember hover:underline">
                  Entrar com o Discord
                </Link>
              )}
            </p>
          )}
          {dados.staff && <p className="text-xs text-dim">Staff: clique em qualquer ícone para trocar a imagem (PNG, JPG ou WebP; fica 64×64).</p>}
          {aviso && <p className="text-sm text-fog" aria-live="polite">{aviso}</p>}
          {colando && (
            <ColarReceitas
              existentes={comReceita}
              categoriaInicial={categoriaAtual}
              onCancelar={() => setColando(false)}
              onFeito={(msg) => {
                setAviso(msg);
                setColando(false);
                carregar();
              }}
            />
          )}
          {editando && (
            <Editor
              key={editando.id ?? "novo"}
              inicial={editando.form}
              id={editando.id}
              nomes={nomes}
              onCancelar={() => setEditando(null)}
              onSalvo={() => {
                setAviso("Receita salva.");
                setEditando(null);
                carregar();
              }}
            />
          )}

          {!receitas.length ? (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">Nenhuma receita cadastrada ainda.</p>
          ) : !filtradas.length ? (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">
              {b ? "Nenhuma receita com essa busca." : `Nenhuma receita em ${categoriaAtual ? categoriaAtual.replace(" / ", " · ") : prof === "__outras" ? "Outras" : prof} ainda.`}
            </p>
          ) : (
            <div className="space-y-8">
              {grupos.map(([g, xs]) => (
                <section key={g} className="space-y-2">
                  <h3 className="flex items-baseline gap-2 font-display text-lg text-mist">
                    {g.replace(" / ", " · ")}
                    <span className="font-mono text-xs tabular-nums text-dim">{xs.length}</span>
                  </h3>
                  <ul className="grid gap-2 md:grid-cols-2">
                    {xs.map((r) => (
                      <li key={r.id} className="space-y-3 border border-tide/60 bg-abyss p-4">
                        <div className="flex items-start gap-3">
                          <IconeItem nome={r.produto} tamanho="lg" />
                          <div className="min-w-0 flex-1">
                            <p className="text-base leading-snug text-mist">{r.produto}</p>
                            <p className="mt-0.5 text-xs text-dim">{[`rende ${numeroBR(r.rende)}`, r.taxa ? `${numeroBR(r.taxa)} Kinah` : ""].filter(Boolean).join(" · ")}</p>
                            {r.nota && <p className="mt-1 text-xs whitespace-pre-line text-fog">{r.nota}</p>}
                          </div>
                          <span className="flex shrink-0 gap-1">
                            <Link href={`/aion2/tools/fabricacao?r=${r.id}&q=1`} className="btn btn-ghost min-h-9 px-2" aria-label={`Calcular ${r.produto}`} title="Calcular">
                              <Hammer className="h-4 w-4" aria-hidden />
                            </Link>
                            {dados.staff && (
                              <>
                                <button type="button" onClick={() => setEditando({ id: r.id, form: { produto: r.produto, categoria: r.categoria, rende: r.rende, taxa: r.taxa, nota: r.nota, ingredientes: r.ingredientes.map((i) => ({ ...i })) } })} className="btn btn-ghost min-h-9 px-2" aria-label={`Editar ${r.produto}`}>
                                  <Pencil className="h-4 w-4" aria-hidden />
                                </button>
                                <button type="button" onClick={() => setApagando(apagando === r.id ? null : r.id)} className="btn btn-ghost min-h-9 px-2" aria-label={`Apagar ${r.produto}`}>
                                  <Trash2 className="h-4 w-4" aria-hidden />
                                </button>
                              </>
                            )}
                          </span>
                        </div>
                        <ul className="divide-y divide-tide/30 border-t border-tide/30" aria-label={`Materiais de ${r.produto}`}>
                          {r.ingredientes.map((i) => (
                            <li key={i.nome} className="flex items-center gap-3 py-1.5">
                              <IconeItem nome={i.nome} />
                              <span className={cn("min-w-0 flex-1 text-sm", comReceita.has(chave(i.nome)) ? "text-mist" : "text-fog")}>
                                {i.nome}
                                {comReceita.has(chave(i.nome)) && <Hammer className="ml-1.5 inline h-3 w-3 text-rune" aria-label="também é fabricado" />}
                              </span>
                              <span className="font-mono text-sm tabular-nums text-ember">×{numeroBR(i.quantidade)}</span>
                            </li>
                          ))}
                        </ul>
                        {apagando === r.id && (
                          <div className="flex flex-wrap items-center gap-2 border border-danger/40 bg-danger/5 p-2 text-xs text-mist">
                            Apagar a receita de {r.produto}? Não dá para desfazer.
                            <button type="button" onClick={() => apagar(r)} className="btn min-h-8 border border-danger px-3 text-xs text-danger">
                              Apagar
                            </button>
                            <button type="button" onClick={() => setApagando(null)} className="btn btn-ghost min-h-8 px-3 text-xs">
                              Cancelar
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
    </IconesCtx.Provider>
  );
}
