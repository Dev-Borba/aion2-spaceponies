"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Loader2, Replace, RotateCcw, Search, X } from "lucide-react";
import type { Equipamento, Ficha, ItemDetalhe } from "@/lib/aion2/official";
import type { ItemCatalogo } from "@/lib/aion2/itens";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { caminho, Diferenca, Escolher, Icone, num, pegar, refParaTexto, somar, textoParaRef, type Ref } from "@/components/aion2/personagens/comum";
import { cn } from "@/lib/cn";

type Detalhe = ItemDetalhe & { aviso?: string };
/** Um item do catálogo colocado num slot do conjunto, no encantamento escolhido. */
type Troca = { itemId: number; enc: number; max: number | null; detalhe: Detalhe | null; erro: string | null };

const chaveDo = (e: Equipamento) => e.chave || String(e.ordem);
const itemUrl = (r: Ref, ordem: number) => `${caminho(r)}/item?slot=${ordem}`;
const catalogoUrl = (id: number, enc: number) => `/api/aion2/itens/${id}?enc=${enc}`;

/** Troca na URL: chave!item!encantamento */
const trocaParaTexto = (chave: string, t: Troca) => `${chave}!${t.itemId}!${t.enc}`;
function textoParaTroca(v: string): [string, Troca] | null {
  const [chave, id, enc] = v.split("!");
  const n = Number(id);
  const e = Number(enc ?? 0);
  return chave && /^[A-Za-z0-9]{1,30}$/.test(chave) && Number.isInteger(n) && n > 0 && Number.isInteger(e) && e >= 0 && e <= 50 ? [chave, { itemId: n, enc: e, max: null, detalhe: null, erro: null }] : null;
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

const GRAUS = ["Mythic", "Epic", "Unique", "Legend", "Rare", "Special", "Common"];

function NomeItem({ nome, grau, encantamento, className }: { nome: string; grau: string; encantamento: number; className?: string }) {
  return (
    <span className={cn("truncate", className)} style={{ color: corDoGrau(grau) }}>
      {encantamento > 0 ? `+${encantamento} ` : ""}
      {nome}
    </span>
  );
}

/* ───────── Escolher o item que entra no slot ───────── */

function EscolherItem({ slot, chave, classe, atualId, onItem, onFechar }: { slot: string; chave: string; classe: string; atualId: number | null; onItem: (it: ItemCatalogo) => void; onFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const [grau, setGrau] = useState("");
  const [itens, setItens] = useState<ItemCatalogo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const t = window.setTimeout(() => {
      pegar<{ itens: ItemCatalogo[] }>(`/api/aion2/itens?${new URLSearchParams({ slot: chave, classe, q: busca.trim() })}`)
        .then((d) => vivo && (setItens(d.itens), setErro(null)))
        .catch((e) => vivo && setErro((e as Error).message));
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [chave, classe, busca]);

  const graus = itens ? GRAUS.filter((g) => itens.some((i) => i.grau === g)) : [];
  const lista = (itens ?? []).filter((i) => !grau || i.grau === grau);

  return (
    <div className="space-y-3 border-t border-tide/40 bg-night/50 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-mist">
          {slot || "Item"} para <strong>{classe || "a classe"}</strong>
        </p>
        <button type="button" onClick={onFechar} className="btn btn-ghost min-h-9 px-2" aria-label="Fechar">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input value={busca} onChange={(e) => setBusca(e.target.value.slice(0, 40))} placeholder="Buscar pelo nome do item" aria-label="Buscar pelo nome do item" className="input pl-9" />
        </label>
        <select value={grau} onChange={(e) => setGrau(e.target.value)} aria-label="Raridade" className="input">
          <option value="">Todas as raridades</option>
          {graus.map((g) => (
            <option key={g} value={g}>
              {itens?.find((i) => i.grau === g && i.grauNome)?.grauNome || g}
            </option>
          ))}
        </select>
      </div>

      {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      {!itens && !erro && (
        <p className="flex items-center gap-2 text-sm text-fog">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando itens…
        </p>
      )}
      {itens && lista.length === 0 && (
        <p className="text-sm text-fog">{busca || grau ? "Nenhum item com esse filtro." : "Ainda não conhecemos itens deste slot para essa classe. O catálogo cresce a cada personagem visto; volte mais tarde."}</p>
      )}
      {lista.length > 0 && (
        <ul className="grid max-h-96 gap-px overflow-y-auto bg-tide/40 sm:grid-cols-2" data-lenis-prevent>
          {lista.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onItem(i)} className={cn("flex w-full items-center gap-3 bg-abyss p-3 text-left transition-colors hover:bg-night", i.id === atualId && "bg-gold/5")}>
                <Icone src={i.icone} grau={i.grau} size={36} />
                <span className="min-w-0">
                  <NomeItem nome={i.nome} grau={i.grau} encantamento={0} className="block text-sm" />
                  <span className="block truncate text-xs text-dim">{[i.grauNome, i.categoria, i.nivel !== null ? `nível ${i.nivel}` : "", i.id === atualId ? "o que está usando" : ""].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-dim">Só aparecem itens já vistos em personagens reais. As pedras mágicas são de cada item e não entram na troca.</p>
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
  const [editando, setEditando] = useState<string | null>(null);
  const geracao = useRef(0);

  const carregarTroca = useCallback((chave: string, t: Troca) => {
    pegar<Detalhe>(catalogoUrl(t.itemId, t.enc))
      .then((d) =>
        setTrocas((x) =>
          x[chave] && x[chave].itemId === t.itemId && x[chave].enc === t.enc ? { ...x, [chave]: { ...x[chave], detalhe: d, erro: null, max: d.maxEncantamento ?? x[chave].max } } : x,
        ),
      )
      .catch((e) => setTrocas((x) => (x[chave] && x[chave].itemId === t.itemId ? { ...x, [chave]: { ...x[chave], erro: (e as Error).message } } : x)));
  }, []);

  // Personagem base: ficha e depois os atributos de cada item.
  useEffect(() => {
    if (!base) return;
    const minha = ++geracao.current;
    setCarregandoBase(true);
    setErroBase(null);
    setDetalhes({});
    pegar<Ficha>(caminho(base))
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
  }, [base]);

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
  const colocar = (e: Equipamento) => (it: ItemCatalogo) => {
    const k = chaveDo(e);
    const max = it.maxEncantamento;
    const t: Troca = { itemId: it.id, enc: Math.min(e.encantamento, max ?? e.encantamento), max, detalhe: null, erro: null };
    setTrocas((x) => ({ ...x, [k]: t }));
    setEditando(null);
    carregarTroca(k, t);
  };
  const mudarEnc = (chave: string, enc: number) => {
    const atual = trocas[chave];
    if (!atual) return;
    const t: Troca = { ...atual, enc, detalhe: null, erro: null };
    setTrocas((x) => ({ ...x, [chave]: t }));
    carregarTroca(chave, t);
  };
  const desfazer = (chave: string) =>
    setTrocas((x) => {
      const resto = { ...x };
      delete resto[chave];
      return resto;
    });

  const equip = useMemo(() => (ficha ? [...ficha.equipamentos].sort((a, b) => a.ordem - b.ordem) : []), [ficha]);
  const det = useCallback(
    (e: Equipamento) => {
      const d = detalhes[e.ordem];
      return d && d !== "erro" ? d : null;
    },
    [detalhes],
  );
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

      {!ficha && !carregandoBase && <p className="text-sm text-fog">Escolha um personagem para ver o conjunto que ele usa. Depois, troque os itens por outros da mesma classe e veja como a soma dos atributos muda.</p>}

      {ficha && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <section aria-labelledby="pl-equip">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="pl-equip" className="font-display text-2xl text-mist">Conjunto</h2>
                <p className="text-sm text-fog">Use “Trocar” em um slot para escolher outro item de {ficha.classe || "da classe"}.</p>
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
                const max = t?.max ?? t?.detalhe?.maxEncantamento ?? null;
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
                                {t.detalhe.aviso && <span className="block text-xs text-gold">{t.detalhe.aviso}</span>}
                              </span>
                            </>
                          ) : t.erro ? (
                            <span className="text-xs text-danger">{t.erro}</span>
                          ) : (
                            <Loader2 className="h-4 w-4 animate-spin text-dim" aria-label="Carregando item" />
                          )}
                        </span>
                      )}
                      <span className="flex shrink-0 items-center gap-1">
                        {t && max !== null && max > 0 && (
                          <select value={t.enc} onChange={(ev) => mudarEnc(k, Number(ev.target.value))} aria-label={`Encantamento: ${e.slot}`} className="input h-9 min-h-0 w-20 py-0 text-xs">
                            {Array.from({ length: max + 1 }, (_, n) => (
                              <option key={n} value={n}>
                                +{n}
                              </option>
                            ))}
                          </select>
                        )}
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
                    {editando === k && <EscolherItem slot={e.slot} chave={k} classe={ficha.classe} atualId={t?.itemId ?? e.itemId} onItem={colocar(e)} onFechar={() => setEditando(null)} />}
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
              Não é o total do personagem: atributos próprios, Daevanion, títulos e outros bônus ficam de fora. Um item trocado entra sem pedras mágicas. Serve para comparar conjuntos entre si.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
