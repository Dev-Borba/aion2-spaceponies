"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Loader2, Replace, RotateCcw, X } from "lucide-react";
import type { Equipamento, Ficha, ItemDetalhe } from "@/lib/aion2/official";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { caminho, Diferenca, Escolher, Icone, num, pegar, refParaTexto, somar, textoParaRef, type Ref } from "@/components/aion2/personagens/comum";
import { cn } from "@/lib/cn";

/** Um item de outro personagem colocado num slot do conjunto. */
type Troca = { fonte: Ref; ordem: number; detalhe: ItemDetalhe | null; erro: string | null };

/** Brinco 1 e 2, Anel 1 e 2 etc. aceitam os mesmos itens. */
const grupo = (chave: string) => chave.replace(/\d+$/, "");
const chaveDo = (e: Equipamento) => e.chave || String(e.ordem);
const itemUrl = (r: Ref, ordem: number) => `${caminho(r)}/item?slot=${ordem}`;

/** Troca na URL: chave!regiao~servidor~id!ordem */
const trocaParaTexto = (chave: string, t: Troca) => `${chave}!${refParaTexto(t.fonte)}!${t.ordem}`;
function textoParaTroca(v: string): [string, Troca] | null {
  const [chave, ref, ordem] = v.split("!");
  const fonte = textoParaRef(ref);
  const n = Number(ordem);
  return chave && /^[A-Za-z0-9]{1,30}$/.test(chave) && fonte && Number.isInteger(n) && n > 0 && n <= 60 ? [chave, { fonte, ordem: n, detalhe: null, erro: null }] : null;
}

/** Roda as tarefas de 2 em 2 para não pedir tudo de uma vez ao site oficial. */
async function aos2<T>(itens: T[], fazer: (x: T) => Promise<void>) {
  const fila = [...itens];
  await Promise.all(
    [0, 1].map(async () => {
      for (let x = fila.shift(); x !== undefined; x = fila.shift()) await fazer(x);
    }),
  );
}

type Soma = Map<string, { n: number | null; pct: boolean }>;
function somarConjunto(itens: (ItemDetalhe | null | undefined)[]): Soma {
  const total: Soma = new Map();
  for (const it of itens) {
    if (!it) continue;
    for (const [nome, v] of somar([...it.principais, ...it.adicionais, ...it.pedras])) {
      const t = total.get(nome) ?? { n: 0, pct: false };
      t.n = t.n === null || v.n === null ? null : t.n + v.n;
      t.pct ||= v.pct;
      total.set(nome, t);
    }
  }
  return total;
}
const fmt = (v: { n: number | null; pct: boolean } | undefined) => (!v ? "—" : v.n === null ? "?" : `${num(Math.round(v.n * 100) / 100)}${v.pct ? "%" : ""}`);

function NomeItem({ nome, grau, encantamento, className }: { nome: string; grau: string; encantamento: number; className?: string }) {
  return (
    <span className={cn("truncate", className)} style={{ color: corDoGrau(grau) }}>
      {encantamento > 0 ? `+${encantamento} ` : ""}
      {nome}
    </span>
  );
}

/* ───────── Escolher o item que entra no slot ───────── */

function EscolherItem({ slot, chave, fontes, onFonte, onItem, onFechar }: { slot: string; chave: string; fontes: Ficha[]; onFonte: (r: Ref) => Promise<Ficha>; onItem: (fonte: Ref, ordem: number) => void; onFechar: () => void }) {
  const [sel, setSel] = useState<Ficha | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const compat = sel ? sel.equipamentos.filter((e) => grupo(chaveDo(e)) === grupo(chave)) : [];
  const refDe = (f: Ficha): Ref => ({ regiao: f.regiao, servidor: f.serverId, id: f.id });

  async function escolher(r: Ref) {
    setCarregando(true);
    setErro(null);
    try {
      setSel(await onFonte(r));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="space-y-4 border-t border-tide/40 bg-night/50 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-mist">
          Trocar <strong>{slot || "item"}</strong> por um item de outro personagem
        </p>
        <button type="button" onClick={onFechar} className="btn btn-ghost min-h-9 px-2" aria-label="Fechar">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {fontes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fontes.map((f) => (
            <button key={refParaTexto(refDe(f))} type="button" onClick={() => setSel(f)} className={cn("border px-3 py-1.5 text-xs transition-colors", sel?.id === f.id ? "border-gold bg-gold/10 text-mist" : "border-tide/60 text-fog hover:text-mist")}>
              {f.nome} <span className="text-dim">· {f.classe}</span>
            </button>
          ))}
        </div>
      )}

      {!sel && <Escolher rotulo="Pegar item de" ficha={null} carregando={carregando} erro={erro} onEscolher={escolher} onTrocar={() => undefined} />}

      {sel && (
        <div className="space-y-2">
          <p className="text-xs text-dim">
            Itens de <span className="text-mist">{sel.nome}</span> que servem nesse slot:
            <button type="button" onClick={() => setSel(null)} className="ml-2 text-ember hover:underline">
              buscar outro personagem
            </button>
          </p>
          {compat.length === 0 ? (
            <p className="text-sm text-fog">{sel.nome} não tem nada equipado nesse tipo de slot.</p>
          ) : (
            <ul className="grid gap-px bg-tide/40 sm:grid-cols-2">
              {compat.map((e) => (
                <li key={e.ordem}>
                  <button type="button" onClick={() => onItem(refDe(sel), e.ordem)} className="flex w-full items-center gap-3 bg-abyss p-3 text-left transition-colors hover:bg-night">
                    <Icone src={e.icone} grau={e.grau} size={36} />
                    <span className="min-w-0">
                      <NomeItem nome={e.nome} grau={e.grau} encantamento={e.encantamento} className="block text-sm" />
                      <span className="block text-xs text-dim">{e.slot}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────── Planejador ───────── */

export function EquipmentPlanner({ inicialBase, inicialTrocas = [] }: { inicialBase?: string; inicialTrocas?: string[] }) {
  const [base, setBase] = useState<Ref | null>(textoParaRef(inicialBase));
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [carregandoBase, setCarregandoBase] = useState(!!textoParaRef(inicialBase));
  const [erroBase, setErroBase] = useState<string | null>(null);
  const [detalhes, setDetalhes] = useState<Record<number, ItemDetalhe | "erro">>({});
  const [trocas, setTrocas] = useState<Record<string, Troca>>(() => Object.fromEntries(inicialTrocas.map(textoParaTroca).filter((x): x is [string, Troca] => !!x)));
  const [fontes, setFontes] = useState<Ficha[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const geracao = useRef(0);

  // Fichas de outros personagens já abertas (para não pedir de novo).
  const fichasCache = useRef(new Map<string, Promise<Ficha>>());
  const pegarFicha = useCallback((r: Ref) => {
    const k = refParaTexto(r);
    let p = fichasCache.current.get(k);
    if (!p) {
      p = pegar<Ficha>(caminho(r));
      p.catch(() => fichasCache.current.delete(k));
      fichasCache.current.set(k, p);
    }
    return p;
  }, []);
  const lembrarFonte = useCallback((f: Ficha) => setFontes((xs) => (xs.some((x) => x.id === f.id) ? xs : [...xs, f].slice(-6))), []);

  const carregarTroca = useCallback(
    (chave: string, t: Troca) => {
      pegarFicha(t.fonte).then(lembrarFonte, () => undefined);
      pegar<ItemDetalhe>(itemUrl(t.fonte, t.ordem))
        .then((d) => setTrocas((x) => (x[chave] && x[chave].fonte.id === t.fonte.id && x[chave].ordem === t.ordem ? { ...x, [chave]: { ...x[chave], detalhe: d, erro: null } } : x)))
        .catch((e) => setTrocas((x) => (x[chave] ? { ...x, [chave]: { ...x[chave], erro: (e as Error).message } } : x)));
    },
    [pegarFicha, lembrarFonte],
  );

  // Personagem base: ficha e depois os atributos de cada item.
  useEffect(() => {
    if (!base) return;
    const minha = ++geracao.current;
    setCarregandoBase(true);
    setErroBase(null);
    setDetalhes({});
    pegarFicha(base)
      .then((f) => {
        if (geracao.current !== minha) return;
        setFicha(f);
        setCarregandoBase(false);
        return aos2(f.equipamentos, async (e) => {
          if (geracao.current !== minha) return;
          const d = await pegar<ItemDetalhe>(itemUrl(base, e.ordem)).catch(() => "erro" as const);
          if (geracao.current === minha) setDetalhes((x) => ({ ...x, [e.ordem]: d }));
        });
      })
      .catch((e) => {
        if (geracao.current !== minha) return;
        setBase(null);
        setFicha(null);
        setCarregandoBase(false);
        setErroBase((e as Error).message);
      });
  }, [base, pegarFicha]);

  // Trocas que vieram no link.
  const iniciou = useRef(false);
  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    for (const [k, t] of Object.entries(trocas)) carregarTroca(k, t);
  }, [trocas, carregarTroca]);

  // O link guarda o planejamento.
  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.delete("t");
    if (base) u.searchParams.set("base", refParaTexto(base));
    else u.searchParams.delete("base");
    for (const [k, t] of Object.entries(trocas)) u.searchParams.append("t", trocaParaTexto(k, t));
    window.history.replaceState(null, "", u.pathname + u.search);
  }, [base, trocas]);

  const escolherBase = (r: Ref) => {
    setFicha(null);
    setTrocas({});
    setEditando(null);
    setBase(r);
  };
  const trocarBase = () => {
    geracao.current++;
    setBase(null);
    setFicha(null);
    setDetalhes({});
    setTrocas({});
    setEditando(null);
  };
  const colocar = (chave: string) => (fonte: Ref, ordem: number) => {
    const t: Troca = { fonte, ordem, detalhe: null, erro: null };
    setTrocas((x) => ({ ...x, [chave]: t }));
    setEditando(null);
    carregarTroca(chave, t);
  };
  const desfazer = (chave: string) =>
    setTrocas((x) => {
      const resto = { ...x };
      delete resto[chave];
      return resto;
    });

  const equip = useMemo(() => (ficha ? [...ficha.equipamentos].sort((a, b) => a.ordem - b.ordem) : []), [ficha]);
  const det = useCallback((e: Equipamento) => {
    const d = detalhes[e.ordem];
    return d && d !== "erro" ? d : null;
  }, [detalhes]);
  const carregados = equip.filter((e) => detalhes[e.ordem] !== undefined).length;
  const falhas = equip.filter((e) => detalhes[e.ordem] === "erro").length;
  const pronto = equip.length > 0 && carregados === equip.length;
  const trocasPendentes = Object.values(trocas).some((t) => !t.detalhe && !t.erro);

  const atual = useMemo(() => somarConjunto(equip.map(det)), [equip, det]);
  const planejado = useMemo(() => somarConjunto(equip.map((e) => (trocas[chaveDo(e)] ? trocas[chaveDo(e)].detalhe : det(e)))), [equip, det, trocas]);
  const nomes = [...new Set([...atual.keys(), ...planejado.keys()])];
  const temTroca = Object.keys(trocas).length > 0;

  return (
    <div className="space-y-10">
      <div className="max-w-xl">
        <Escolher rotulo="Personagem base" ficha={ficha} carregando={carregandoBase} erro={erroBase} onEscolher={escolherBase} onTrocar={trocarBase} />
      </div>

      {!ficha && !carregandoBase && <p className="text-sm text-fog">Escolha um personagem para ver o conjunto que ele usa. Depois, troque itens por itens de outros personagens e veja como a soma dos atributos muda.</p>}

      {ficha && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <section aria-labelledby="pl-equip">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="pl-equip" className="font-display text-2xl text-mist">Conjunto</h2>
                <p className="text-sm text-fog">Use “Trocar” em um slot para testar o item de outro personagem.</p>
              </div>
              {temTroca && (
                <button type="button" onClick={() => setTrocas({})} className="btn btn-ghost min-h-10 px-3 text-xs">
                  <RotateCcw className="h-4 w-4" aria-hidden /> Desfazer todas as trocas
                </button>
              )}
            </div>
            <ul className="divide-y divide-tide/40 border border-tide/50">
              {equip.map((e) => {
                const k = chaveDo(e);
                const t = trocas[k];
                const fonte = t ? fontes.find((f) => f.id === t.fonte.id) : null;
                return (
                  <li key={k} className={cn(t && "bg-gold/5")}>
                    <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                      <span className="w-20 shrink-0 text-xs text-dim sm:w-24">{e.slot || "Outro"}</span>
                      <span className={cn("flex min-w-0 flex-1 items-center gap-2", t && "opacity-50")}>
                        <Icone src={e.icone} grau={e.grau} size={32} />
                        <NomeItem nome={e.nome} grau={e.grau} encantamento={e.encantamento} className={cn("text-sm", t && "line-through")} />
                        {detalhes[e.ordem] === undefined && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-dim" aria-label="Carregando atributos" />}
                      </span>
                      {t && (
                        <span className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
                          <ArrowRight className="h-4 w-4 shrink-0 text-gold" aria-hidden />
                          {t.detalhe ? (
                            <>
                              <Icone src={t.detalhe.icone} grau={t.detalhe.grau} size={32} />
                              <span className="min-w-0">
                                <NomeItem nome={t.detalhe.nome} grau={t.detalhe.grau} encantamento={t.detalhe.encantamento} className="block text-sm" />
                                {fonte && <span className="block truncate text-xs text-dim">de {fonte.nome}</span>}
                              </span>
                            </>
                          ) : t.erro ? (
                            <span className="text-xs text-danger">{t.erro}</span>
                          ) : (
                            <Loader2 className="h-4 w-4 animate-spin text-dim" aria-label="Carregando item" />
                          )}
                        </span>
                      )}
                      <span className="flex shrink-0 gap-1">
                        {t && (
                          <button type="button" onClick={() => desfazer(k)} className="btn btn-ghost min-h-9 px-2 text-xs" aria-label={`Desfazer troca: ${e.slot}`}>
                            <RotateCcw className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                        <button type="button" onClick={() => setEditando(editando === k ? null : k)} aria-expanded={editando === k} aria-label={`Trocar: ${e.slot || "item"}`} className="btn btn-ghost min-h-9 px-3 text-xs">
                          <Replace className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Trocar</span>
                        </button>
                      </span>
                    </div>
                    {editando === k && (
                      <EscolherItem
                        slot={e.slot}
                        chave={k}
                        fontes={fontes}
                        onFonte={async (r) => {
                          const f = await pegarFicha(r);
                          lembrarFonte(f);
                          return f;
                        }}
                        onItem={colocar(k)}
                        onFechar={() => setEditando(null)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="pl-soma" className="xl:sticky xl:top-[calc(var(--nav-h)+4rem)]">
            <h2 id="pl-soma" className="font-display text-2xl text-mist">Soma dos atributos</h2>
            <p className="mb-4 text-sm text-fog">Soma dos itens: base, encantamento e pedras mágicas.</p>
            {!pronto && (
              <p className="mb-3 flex items-center gap-2 text-xs text-dim">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Carregando atributos dos itens ({carregados}/{equip.length})…
              </p>
            )}
            {falhas > 0 && pronto && <p className="mb-3 text-xs text-danger">{falhas} item(ns) não carregaram e ficaram fora da soma. Recarregue a página para tentar de novo.</p>}
            {trocasPendentes && <p className="mb-3 text-xs text-dim">Carregando os itens trocados…</p>}
            {nomes.length > 0 && (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-tide text-xs text-dim">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-normal">Atributo</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">Atual</th>
                    {temTroca && <th scope="col" className="py-2 pr-3 text-right font-normal">Planejado</th>}
                    {temTroca && <th scope="col" className="py-2 text-right font-normal">Diferença</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-tide/30">
                  {nomes.map((n) => {
                    const a = atual.get(n);
                    const p = planejado.get(n);
                    return (
                      <tr key={n}>
                        <th scope="row" className="py-1.5 pr-3 font-normal text-fog">{n}</th>
                        <td className="whitespace-nowrap py-1.5 pr-3 text-right font-mono tabular-nums text-mist">{fmt(a)}</td>
                        {temTroca && <td className="whitespace-nowrap py-1.5 pr-3 text-right font-mono tabular-nums text-mist">{fmt(p)}</td>}
                        {temTroca && (
                          <td className="py-1.5 text-right">
                            <Diferenca a={a?.n ?? (a ? null : 0)} b={p?.n ?? (p ? null : 0)} pct={!!(a?.pct || p?.pct)} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className="mt-4 text-xs leading-relaxed text-dim">
              Não é o total do personagem: atributos próprios, Daevanion, títulos e outros bônus ficam de fora. Serve para comparar conjuntos entre si.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
