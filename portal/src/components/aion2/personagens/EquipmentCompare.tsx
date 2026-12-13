"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ChevronDown, Loader2 } from "lucide-react";
import type { Equipamento, Ficha, ItemDetalhe } from "@/lib/aion2/official";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { caminho, Diferenca, Escolher, Icone, num, pegar, refParaTexto, somar, textoParaRef, type Ref } from "@/components/aion2/personagens/comum";
import { cn } from "@/lib/cn";

type Lado = "a" | "b";

/* ───────── Atributos de um par de itens ───────── */

type Linha = { grupo: string; nome: string; a: number | null; b: number | null; ta: string; tb: string; pct: boolean };
const GRUPOS: [keyof Pick<ItemDetalhe, "principais" | "adicionais" | "pedras">, string][] = [
  ["principais", "Atributos principais"],
  ["adicionais", "Atributos adicionais"],
  ["pedras", "Pedras mágicas"],
];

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
        <Escolher rotulo="Personagem A" ficha={fa} carregando={carregando.a} erro={erros.a} onEscolher={escolher("a")} onTrocar={trocar("a")} />
        <button type="button" onClick={inverter} disabled={!refs.a && !refs.b} className="btn btn-ghost mx-auto min-h-11 px-3 disabled:opacity-40 lg:mt-8" aria-label="Inverter A e B" title="Inverter A e B">
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
        </button>
        <Escolher rotulo="Personagem B" ficha={fb} carregando={carregando.b} erro={erros.b} onEscolher={escolher("b")} onTrocar={trocar("b")} />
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
