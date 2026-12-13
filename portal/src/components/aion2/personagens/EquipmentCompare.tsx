"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronDown, Loader2, Search, X } from "lucide-react";
import type { AtributoItem, Busca, Equipamento, Ficha, ItemDetalhe } from "@/lib/aion2/official";
import { NOME_MAX, REGIOES } from "@/lib/aion2/character-search";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { cn } from "@/lib/cn";

/** Personagem escolhido: região, servidor e id oficial (vai na URL como regiao~servidor~id). */
type Ref = { regiao: string; servidor: string; id: string };
type Lado = "a" | "b";

export const refParaTexto = (r: Ref) => `${r.regiao}~${r.servidor}~${r.id}`;
export function textoParaRef(v: string | null | undefined): Ref | null {
  const [regiao, servidor, id] = String(v ?? "").split("~");
  return regiao && /^\d{1,6}$/.test(servidor ?? "") && /^[A-Za-z0-9_\-=]{10,120}$/.test(id ?? "") ? { regiao, servidor, id } : null;
}
const caminho = (r: Ref) => `/api/aion2/personagens/${r.regiao}/${r.servidor}/${encodeURIComponent(r.id)}`;
const paginaDaFicha = (r: Ref) => `/aion2/personagens/${r.regiao}/${r.servidor}/${encodeURIComponent(r.id)}`;

async function pegar<T>(url: string): Promise<T> {
  const r = await fetch(url).catch(() => null);
  const d = r ? await r.json().catch(() => null) : null;
  if (!r || !r.ok) throw new Error(d?.error ?? "Não foi possível carregar agora. Tente de novo em instantes.");
  return d as T;
}

const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR"));
/** "206", "+60", "5.2%" → número; texto que não é número fica de fora da diferença. */
function paraNumero(v: string): number | null {
  const n = Number(v.replace(/[+\s]/g, "").replace(/%$/, "").replace(/,/g, ""));
  return v.trim() && Number.isFinite(n) ? n : null;
}
const temPct = (v: string) => v.trim().endsWith("%");

function Diferenca({ a, b, pct = false }: { a: number | null; b: number | null; pct?: boolean }) {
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

function Icone({ src, grau, size = 40 }: { src: string | null; grau?: string; size?: number }) {
  return src ? (
    // Ícone oficial do item.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" className="shrink-0 rounded border-2 bg-night object-contain" style={{ borderColor: grau ? corDoGrau(grau) : undefined, width: size, height: size }} />
  ) : (
    <span className="shrink-0 rounded border-2 border-dashed border-tide/60 bg-night" style={{ width: size, height: size }} aria-hidden />
  );
}

/* ───────── Escolher um personagem ───────── */

function Escolher({ lado, ficha, carregando, erro, onEscolher, onTrocar }: { lado: Lado; ficha: Ficha | null; carregando: boolean; erro: string | null; onEscolher: (r: Ref) => void; onTrocar: () => void }) {
  const [nome, setNome] = useState("");
  const [regiao, setRegiao] = useState("la");
  const [res, setRes] = useState<(Busca & { regiao: string }) | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);
  const rotulo = lado === "a" ? "Personagem A" : "Personagem B";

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
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando {rotulo.toLowerCase()}…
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
        <button type="button" onClick={onTrocar} className="btn btn-ghost min-h-10 shrink-0 px-3 text-xs" aria-label={`Trocar ${rotulo}`}>
          <X className="h-4 w-4" aria-hidden /> Trocar
        </button>
      </div>
    );

  return (
    <div className="space-y-3 border border-tide/60 bg-night/40 p-4">
      <p className="hud-label">{rotulo}</p>
      <form onSubmit={buscar} className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_MAX} autoComplete="off" placeholder="Nome do personagem" aria-label={`Nome do ${rotulo}`} className="input" />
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

/* ───────── Atributos de um par de itens ───────── */

type Linha = { grupo: string; nome: string; a: number | null; b: number | null; ta: string; tb: string; pct: boolean };
const GRUPOS: [keyof Pick<ItemDetalhe, "principais" | "adicionais" | "pedras">, string][] = [
  ["principais", "Atributos principais"],
  ["adicionais", "Atributos adicionais"],
  ["pedras", "Pedras mágicas"],
];

/** Total de um atributo: base + o que o encantamento soma. Pedras com o mesmo atributo somam. */
function somar(lista: AtributoItem[]) {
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

function linhas(a: ItemDetalhe | null, b: ItemDetalhe | null): Linha[] {
  const out: Linha[] = [];
  for (const [k, grupo] of GRUPOS) {
    const ma = somar(a?.[k] ?? []);
    const mb = somar(b?.[k] ?? []);
    const nomes = [...ma.keys(), ...[...mb.keys()].filter((n) => !ma.has(n))];
    for (const nome of nomes) {
      const x = ma.get(nome);
      const y = mb.get(nome);
      out.push({ grupo, nome, a: x ? x.n : null, b: y ? y.n : null, ta: x ? x.txt.join(" · ") : "—", tb: y ? y.txt.join(" · ") : "—", pct: !!(x?.pct || y?.pct) });
    }
  }
  return out;
}

function CabecalhoItem({ item, eq }: { item: ItemDetalhe | null; eq: Equipamento | undefined }) {
  if (!eq) return <p className="text-sm text-dim">Nada equipado.</p>;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Icone src={item?.icone ?? eq.icone} grau={eq.grau} size={44} />
      <div className="min-w-0">
        <p className="truncate text-sm" style={{ color: corDoGrau(eq.grau) }}>
          {eq.encantamento > 0 ? `+${eq.encantamento} ` : ""}
          {eq.nome}
        </p>
        {item && (
          <p className="truncate text-xs text-dim">
            {[item.grauNome, item.categoria, item.nivel !== null ? `nível ${item.nivel}` : "", item.maxEncantamento ? `encantamento ${item.encantamento}/${item.maxEncantamento}` : ""].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}

function DetalheDoSlot({ refA, refB, ea, eb }: { refA: Ref; refB: Ref; ea?: Equipamento; eb?: Equipamento }) {
  const [a, setA] = useState<ItemDetalhe | null>(null);
  const [b, setB] = useState<ItemDetalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;
    const um = (r: Ref, e?: Equipamento) => (e ? pegar<ItemDetalhe>(`${caminho(r)}/item?slot=${e.ordem}`) : Promise.resolve(null));
    Promise.all([um(refA, ea), um(refB, eb)])
      .then(([x, y]) => {
        if (!vivo) return;
        setA(x);
        setB(y);
      })
      .catch((err) => vivo && setErro((err as Error).message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [refA, refB, ea, eb]);

  if (carregando)
    return (
      <p className="flex items-center gap-2 px-4 py-4 text-sm text-fog">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando atributos…
      </p>
    );
  if (erro) return <p role="alert" className="px-4 py-4 text-sm text-danger">{erro}</p>;

  const ls = linhas(a, b);
  return (
    <div className="space-y-4 px-4 py-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <CabecalhoItem item={a} eq={ea} />
        <CabecalhoItem item={b} eq={eb} />
      </div>
      {ls.length === 0 ? (
        <p className="text-sm text-dim">O jogo não informou atributos para esses itens.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-dim">
            <tr>
              <th scope="col" className="py-1 pr-3 font-normal">Atributo</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">A</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">B</th>
              <th scope="col" className="py-1 text-right font-normal">B − A</th>
            </tr>
          </thead>
          <tbody>
            {ls.map((l, i) => (
              <Fragment key={`${l.grupo}-${l.nome}`}>
                {(i === 0 || ls[i - 1].grupo !== l.grupo) && (
                  <tr>
                    <th scope="rowgroup" colSpan={4} className="pt-3 pb-1 text-left font-mono text-[10px] uppercase tracking-[0.16em] text-gold">
                      {l.grupo}
                    </th>
                  </tr>
                )}
                <tr className="border-t border-tide/30">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-fog">{l.nome}</th>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap text-mist">{l.ta}</td>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap text-mist">{l.tb}</td>
                  <td className="py-1.5 text-right">
                    <Diferenca a={l.a} b={l.b} pct={l.pct} />
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-dim">Quando o item tem encantamento, o valor aparece como base + bônus do encantamento, e a diferença usa o total.</p>
    </div>
  );
}

/* ───────── Comparador ───────── */

export function EquipmentCompare({ inicialA, inicialB }: { inicialA?: string; inicialB?: string }) {
  const [refs, setRefs] = useState<Record<Lado, Ref | null>>({ a: textoParaRef(inicialA), b: textoParaRef(inicialB) });
  const [fichas, setFichas] = useState<Record<Lado, Ficha | null>>({ a: null, b: null });
  const [carregando, setCarregando] = useState<Record<Lado, boolean>>({ a: !!textoParaRef(inicialA), b: !!textoParaRef(inicialB) });
  const [erros, setErros] = useState<Record<Lado, string | null>>({ a: null, b: null });
  const [aberto, setAberto] = useState<string | null>(null);

  const carregar = useCallback((lado: Lado, r: Ref) => {
    setCarregando((c) => ({ ...c, [lado]: true }));
    setErros((e) => ({ ...e, [lado]: null }));
    pegar<Ficha>(caminho(r))
      .then((f) => setFichas((x) => ({ ...x, [lado]: f })))
      .catch((err) => {
        setRefs((x) => ({ ...x, [lado]: null }));
        setErros((e) => ({ ...e, [lado]: (err as Error).message }));
      })
      .finally(() => setCarregando((c) => ({ ...c, [lado]: false })));
  }, []);

  // Personagens que vieram no link.
  useEffect(() => {
    const a = textoParaRef(inicialA);
    const b = textoParaRef(inicialB);
    if (a) carregar("a", a);
    if (b) carregar("b", b);
  }, [inicialA, inicialB, carregar]);

  // O link da página guarda a comparação.
  useEffect(() => {
    const u = new URL(window.location.href);
    for (const lado of ["a", "b"] as const) {
      const r = refs[lado];
      if (r) u.searchParams.set(lado, refParaTexto(r));
      else u.searchParams.delete(lado);
    }
    window.history.replaceState(null, "", u.pathname + (u.search ? u.search : ""));
  }, [refs]);

  const escolher = (lado: Lado) => (r: Ref) => {
    setRefs((x) => ({ ...x, [lado]: r }));
    setFichas((x) => ({ ...x, [lado]: null }));
    setAberto(null);
    carregar(lado, r);
  };
  const trocar = (lado: Lado) => () => {
    setRefs((x) => ({ ...x, [lado]: null }));
    setFichas((x) => ({ ...x, [lado]: null }));
    setAberto(null);
  };
  const inverter = () => {
    setRefs((x) => ({ a: x.b, b: x.a }));
    setFichas((x) => ({ a: x.b, b: x.a }));
    setAberto(null);
  };

  const fa = fichas.a;
  const fb = fichas.b;
  const prontos = fa && fb && refs.a && refs.b;

  // Slots dos dois, na ordem do jogo.
  const slots = prontos
    ? [...new Map([...fa.equipamentos, ...fb.equipamentos].sort((x, y) => x.ordem - y.ordem).map((e) => [e.chave || String(e.ordem), e.slot])).entries()]
    : [];
  const porChave = (f: Ficha, k: string) => f.equipamentos.find((e) => (e.chave || String(e.ordem)) === k);

  const nomesAtrib = prontos ? [...fa.atributos.map((x) => x.nome), ...fb.atributos.map((x) => x.nome).filter((n) => !fa.atributos.some((x) => x.nome === n))] : [];

  return (
    <div className="space-y-10">
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <Escolher lado="a" ficha={fa} carregando={carregando.a} erro={erros.a} onEscolher={escolher("a")} onTrocar={trocar("a")} />
        <button type="button" onClick={inverter} disabled={!refs.a && !refs.b} className="btn btn-ghost mx-auto min-h-11 px-3 disabled:opacity-40 lg:mt-8" aria-label="Inverter A e B" title="Inverter A e B">
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
        </button>
        <Escolher lado="b" ficha={fb} carregando={carregando.b} erro={erros.b} onEscolher={escolher("b")} onTrocar={trocar("b")} />
      </div>

      {!prontos && <p className="text-sm text-fog">Escolha os dois personagens para ver a comparação. Pode ser de qualquer servidor, região ou raça.</p>}

      {prontos && (
        <>
          <section aria-labelledby="cmp-resumo">
            <h2 id="cmp-resumo" className="mb-3 font-display text-2xl text-mist">Resumo</h2>
            <table className="w-full max-w-2xl text-left text-sm">
              <thead className="border-b border-tide text-xs text-dim">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-normal" />
                  <th scope="col" className="py-2 pr-3 text-right font-normal">{fa.nome}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">{fb.nome}</th>
                  <th scope="col" className="py-2 text-right font-normal">B − A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tide/30">
                {(
                  [
                    ["Poder de combate", fa.poder, fb.poder],
                    ["Nível do item", fa.nivelItem, fb.nivelItem],
                    ["Nível", fa.nivel, fb.nivel],
                  ] as const
                ).map(([n, x, y]) => (
                  <tr key={n}>
                    <th scope="row" className="py-2 pr-3 font-normal text-fog">{n}</th>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-mist">{num(x)}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-mist">{num(y)}</td>
                    <td className="py-2 text-right"><Diferenca a={x} b={y} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-labelledby="cmp-equip">
            <h2 id="cmp-equip" className="mb-1 font-display text-2xl text-mist">Equipamentos</h2>
            <p className="mb-4 text-sm text-fog">Toque em um slot para comparar os atributos dos dois itens.</p>
            <ul className="divide-y divide-tide/40 border border-tide/50">
              {slots.map(([k, rotulo]) => {
                const ea = porChave(fa, k);
                const eb = porChave(fb, k);
                const abertoAqui = aberto === k;
                return (
                  <li key={k} className={cn(abertoAqui && "bg-night/50")}>
                    <button type="button" onClick={() => setAberto(abertoAqui ? null : k)} aria-expanded={abertoAqui} className="grid w-full grid-cols-[1fr_1fr_auto] items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-night sm:grid-cols-[7rem_1fr_1fr_auto]">
                      <span className="col-span-3 text-xs text-dim sm:col-span-1">{rotulo || "Outro"}</span>
                      {[ea, eb].map((e, i) => (
                        <span key={i} className="flex min-w-0 items-center gap-2">
                          <Icone src={e?.icone ?? null} grau={e?.grau} size={32} />
                          <span className="truncate text-xs sm:text-sm" style={{ color: e ? corDoGrau(e.grau) : undefined }}>
                            {e ? `${e.encantamento > 0 ? `+${e.encantamento} ` : ""}${e.nome}` : <span className="text-dim">Vazio</span>}
                          </span>
                        </span>
                      ))}
                      <ChevronDown className={cn("h-4 w-4 text-dim transition-transform", abertoAqui && "rotate-180")} aria-hidden />
                    </button>
                    {abertoAqui && <DetalheDoSlot refA={refs.a!} refB={refs.b!} ea={ea} eb={eb} />}
                  </li>
                );
              })}
            </ul>
          </section>

          {nomesAtrib.length > 0 && (
            <section aria-labelledby="cmp-atrib">
              <h2 id="cmp-atrib" className="mb-1 font-display text-2xl text-mist">Atributos do personagem</h2>
              <p className="mb-4 text-sm text-fog">Os totais que aparecem na ficha oficial de cada um.</p>
              <table className="w-full max-w-2xl text-left text-sm">
                <thead className="border-b border-tide text-xs text-dim">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-normal">Atributo</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">{fa.nome}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">{fb.nome}</th>
                    <th scope="col" className="py-2 text-right font-normal">B − A</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tide/30">
                  {nomesAtrib.map((n) => {
                    const x = fa.atributos.find((s) => s.nome === n)?.valor ?? null;
                    const y = fb.atributos.find((s) => s.nome === n)?.valor ?? null;
                    return (
                      <tr key={n}>
                        <th scope="row" className="py-2 pr-3 font-normal text-fog">{n}</th>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-mist">{num(x)}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-mist">{num(y)}</td>
                        <td className="py-2 text-right"><Diferenca a={x} b={y} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
