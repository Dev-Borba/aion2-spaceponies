"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Lock, Minus, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import type { Ficha, Habilidade } from "@/lib/aion2/official";
import { caminho, Escolher, pegar, refParaTexto, textoParaRef, type Ref } from "@/components/aion2/personagens/comum";
import { cn } from "@/lib/cn";
import { RotacaoBuild, rotacaoParaTexto, rotacaoVazia, textoParaRotacao, type Rotacao } from "@/components/aion2/personagens/RotacaoBuild";

/** Plano de cada habilidade: nível e se fica equipada. */
type Plano = Record<number, { n: number; e: boolean }>;
type Salvo = { id: string; nome: string; p: string; personagem: string; classe: string; b: string; r?: string; em: string };

const CATEGORIAS: [string, string][] = [
  ["Active", "Ativas"],
  ["Passive", "Passivas"],
  ["Dp", "Stigma"],
];
const NIVEL_MAX = 99; // só um limite de segurança do formulário; o jogo não informa o máximo.
const CHAVE_SALVOS = "mabel_builds";

/** Como o site oficial: sem aprender ou com nível 0, a habilidade fica com cadeado e não conta como equipada. */
const liberada = (h: Habilidade) => h.aprendida && h.nivel > 0;
const equipada = (h: Habilidade) => liberada(h) && h.equipada;
const situacao = (h: Habilidade) => (liberada(h) ? `nv ${h.nivel}${h.equipada ? ", equipada" : ""}` : "bloqueada");
const doPersonagem = (cat: Habilidade[]): Plano => Object.fromEntries(cat.map((h) => [h.id, { n: h.nivel, e: equipada(h) }]));
/** Na URL: id.nivel.equipada separados por "_" (ids que terminam em 0000 vão sem os zeros, para o link ficar curto). */
const idCurto = (id: number) => (id % 10000 === 0 ? id / 10000 : id);
const idLongo = (v: number) => (v > 0 && v < 100000 ? v * 10000 : v);
const planoParaTexto = (cat: Habilidade[], p: Plano) => cat.map((h) => `${idCurto(h.id)}.${p[h.id]?.n ?? 0}.${p[h.id]?.e ? 1 : 0}`).join("_");
function textoParaPlano(cat: Habilidade[], v: string | null | undefined): Plano | null {
  if (!v) return null;
  const base = doPersonagem(cat);
  let ok = false;
  for (const parte of v.split("_").slice(0, 80)) {
    const [curto, n, e] = parte.split(".").map(Number);
    const id = idLongo(curto);
    if (base[id] && Number.isInteger(n) && n >= 0 && n <= NIVEL_MAX) {
      base[id] = { n, e: e === 1 };
      ok = true;
    }
  }
  return ok ? base : null;
}

function lerSalvos(): Salvo[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_SALVOS) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.nome === "string" && typeof x.p === "string" && typeof x.b === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
}
const gravarSalvos = (xs: Salvo[]) => {
  try {
    localStorage.setItem(CHAVE_SALVOS, JSON.stringify(xs.slice(0, 30)));
  } catch {
    /* navegador sem espaço ou bloqueado: só não salva */
  }
};

function Contador({ valor, onMudar, rotulo }: { valor: number; onMudar: (n: number) => void; rotulo: string }) {
  return (
    <span className="inline-flex items-center border border-tide/60">
      <button type="button" onClick={() => onMudar(Math.max(0, valor - 1))} disabled={valor <= 0} className="grid h-8 w-8 place-items-center text-fog hover:text-mist disabled:opacity-30" aria-label={`Diminuir nível: ${rotulo}`}>
        <Minus className="h-3.5 w-3.5" aria-hidden />
      </button>
      <span className="w-8 text-center font-mono text-sm tabular-nums text-mist" aria-live="polite">{valor}</span>
      <button type="button" onClick={() => onMudar(Math.min(NIVEL_MAX, valor + 1))} disabled={valor >= NIVEL_MAX} className="grid h-8 w-8 place-items-center text-fog hover:text-mist disabled:opacity-30" aria-label={`Aumentar nível: ${rotulo}`}>
        <Plus className="h-3.5 w-3.5" aria-hidden />
      </button>
    </span>
  );
}

export function BuildPlanner({ inicial }: { inicial: { p?: string; b?: string; n?: string; c?: string; r?: string } }) {
  const [ref, setRef] = useState<Ref | null>(textoParaRef(inicial.p));
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [carregando, setCarregando] = useState(!!textoParaRef(inicial.p));
  const [erro, setErro] = useState<string | null>(null);
  const [plano, setPlano] = useState<Plano>({});
  const [nome, setNome] = useState((inicial.n ?? "").slice(0, 60));
  const [compRef, setCompRef] = useState<Ref | null>(textoParaRef(inicial.c));
  const [comp, setComp] = useState<Ficha | null>(null);
  const [compCarregando, setCompCarregando] = useState(false);
  const [compErro, setCompErro] = useState<string | null>(null);
  const [salvos, setSalvos] = useState<Salvo[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [planoInicial, setPlanoInicial] = useState<string | undefined>(inicial.b);
  const [rotacao, setRotacao] = useState<Rotacao>(rotacaoVazia);
  const [rotacaoInicial, setRotacaoInicial] = useState<string | undefined>(inicial.r);
  /** Muda a cada build aberto, para a seção de rotação começar do zero (modo editar ou ver). */
  const [versao, setVersao] = useState(0);

  useEffect(() => setSalvos(lerSalvos()), []);

  // Personagem de partida: as habilidades da classe e o build atual dele.
  useEffect(() => {
    if (!ref) return;
    let vivo = true;
    setCarregando(true);
    setErro(null);
    pegar<Ficha>(caminho(ref))
      .then((f) => {
        if (!vivo) return;
        setFicha(f);
        setPlano(textoParaPlano(f.catalogo, planoInicial) ?? doPersonagem(f.catalogo));
        setPlanoInicial(undefined);
        setRotacao(textoParaRotacao(rotacaoInicial, f.catalogo) ?? rotacaoVazia());
        setRotacaoInicial(undefined);
        setVersao((v) => v + 1);
      })
      .catch((e) => {
        if (!vivo) return;
        setRef(null);
        setFicha(null);
        setErro((e as Error).message);
      })
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [ref]); // eslint-disable-line react-hooks/exhaustive-deps

  // Personagem para comparar.
  useEffect(() => {
    if (!compRef) return setComp(null);
    let vivo = true;
    setCompCarregando(true);
    setCompErro(null);
    pegar<Ficha>(caminho(compRef))
      .then((f) => vivo && setComp(f))
      .catch((e) => {
        if (!vivo) return;
        setCompRef(null);
        setCompErro((e as Error).message);
      })
      .finally(() => vivo && setCompCarregando(false));
    return () => {
      vivo = false;
    };
  }, [compRef]);

  const texto = useMemo(() => (ficha ? planoParaTexto(ficha.catalogo, plano) : ""), [ficha, plano]);
  const textoRotacao = useMemo(() => (ficha ? rotacaoParaTexto(rotacao) : ""), [ficha, rotacao]);

  // O link guarda o build.
  useEffect(() => {
    if (!ficha && ref) return;
    const u = new URL(window.location.href);
    for (const k of ["p", "b", "n", "c", "r"]) u.searchParams.delete(k);
    if (ref) u.searchParams.set("p", refParaTexto(ref));
    if (ficha && texto) u.searchParams.set("b", texto);
    if (nome.trim()) u.searchParams.set("n", nome.trim());
    if (compRef) u.searchParams.set("c", refParaTexto(compRef));
    if (ficha && textoRotacao) u.searchParams.set("r", textoRotacao);
    window.history.replaceState(null, "", u.pathname + u.search);
  }, [ref, ficha, texto, nome, compRef, textoRotacao]);

  const avisar = useCallback((m: string) => {
    setAviso(m);
    window.setTimeout(() => setAviso(null), 2500);
  }, []);

  const mudar = (id: number, v: Partial<{ n: number; e: boolean }>) => setPlano((p) => ({ ...p, [id]: { ...p[id], ...v } }));
  const escolher = (r: Ref) => {
    setFicha(null);
    setPlano({});
    setPlanoInicial(undefined);
    setRotacaoInicial(undefined);
    setRotacao(rotacaoVazia());
    setRef(r);
  };
  const trocar = () => {
    setRef(null);
    setFicha(null);
    setPlano({});
    setRotacao(rotacaoVazia());
  };

  const salvar = () => {
    if (!ficha || !ref) return;
    const titulo = nome.trim() || `Build de ${ficha.classe || ficha.nome}`;
    const novo: Salvo = { id: Math.random().toString(36).slice(2, 10), nome: titulo, p: refParaTexto(ref), personagem: ficha.nome, classe: ficha.classe, b: texto, r: textoRotacao || undefined, em: new Date().toISOString() };
    const xs = [novo, ...lerSalvos().filter((x) => !(x.nome === titulo && x.p === novo.p))];
    gravarSalvos(xs);
    setSalvos(xs.slice(0, 30));
    setNome(titulo);
    avisar("Build salvo neste navegador.");
  };
  const apagar = (id: string) => {
    const xs = lerSalvos().filter((x) => x.id !== id);
    gravarSalvos(xs);
    setSalvos(xs);
  };
  const abrir = (s: Salvo) => {
    const r = textoParaRef(s.p);
    if (!r) return;
    setNome(s.nome);
    if (ficha && ref && refParaTexto(ref) === s.p) {
      setPlano(textoParaPlano(ficha.catalogo, s.b) ?? doPersonagem(ficha.catalogo));
      setRotacao(textoParaRotacao(s.r, ficha.catalogo) ?? rotacaoVazia());
      setVersao((v) => v + 1);
    } else {
      setFicha(null);
      setPlanoInicial(s.b);
      setRotacaoInicial(s.r);
      setRef(r);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      avisar("Link copiado.");
    } catch {
      avisar("Não consegui copiar. Copie o endereço da página.");
    }
  };

  const cat = ficha?.catalogo ?? [];
  const compPorId = useMemo(() => new Map((comp?.catalogo ?? []).map((h) => [h.id, h])), [comp]);
  const mesmaClasse = !!comp && !!ficha && comp.classe === ficha.classe;
  const mudou = (h: Habilidade) => plano[h.id] && (plano[h.id].n !== h.nivel || plano[h.id].e !== equipada(h));
  const nMudancas = cat.filter(mudou).length;

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <Escolher rotulo="Personagem de partida" ficha={ficha} carregando={carregando} erro={erro} onEscolher={escolher} onTrocar={trocar} />
        {ficha && (
          <Escolher
            rotulo="Comparar com (opcional)"
            ficha={comp}
            carregando={compCarregando}
            erro={compErro}
            onEscolher={(r) => setCompRef(r)}
            onTrocar={() => {
              setCompRef(null);
              setComp(null);
            }}
          />
        )}
      </div>

      {!ficha && !carregando && (
        <p className="max-w-2xl text-sm text-fog">
          Escolha um personagem da classe que você quer planejar. As habilidades da classe vêm do jogo, junto com o build atual dele. Depois é só mudar os níveis e o que fica equipado, salvar e compartilhar o link.
        </p>
      )}

      {ficha && comp && !mesmaClasse && <p className="border border-gold/40 bg-gold/5 px-4 py-3 text-sm text-mist">{comp.nome} é {comp.classe || "de outra classe"}. Escolha alguém de {ficha.classe} para comparar.</p>}

      {ficha && (
        <>
          <div className="flex flex-wrap items-end gap-3 border border-tide/60 bg-night/40 p-4">
            <label className="block min-w-56 flex-1">
              <span className="text-sm font-medium text-mist">Nome do build</span>
              <input value={nome} onChange={(e) => setNome(e.target.value.slice(0, 60))} placeholder={`Build de ${ficha.classe || ficha.nome}`} className="input mt-1.5" />
            </label>
            <button type="button" onClick={salvar} className="btn btn-primary min-h-11 px-4">
              <Save className="h-4 w-4" aria-hidden /> Salvar
            </button>
            <button type="button" onClick={copiar} className="btn btn-ghost min-h-11 px-4">
              <Copy className="h-4 w-4" aria-hidden /> Copiar link
            </button>
            <button type="button" onClick={() => setPlano(doPersonagem(cat))} disabled={nMudancas === 0} className="btn btn-ghost min-h-11 px-4 disabled:opacity-40">
              <RotateCcw className="h-4 w-4" aria-hidden /> Voltar ao atual
            </button>
            {mesmaClasse && (
              <button
                type="button"
                onClick={() => {
                  setPlano(Object.fromEntries(cat.map((h) => {
                    const c = compPorId.get(h.id) ?? h;
                    return [h.id, { n: c.nivel, e: equipada(c) }];
                  })));
                  avisar(`Build de ${comp!.nome} copiado para o plano.`);
                }}
                className="btn btn-ghost min-h-11 px-4"
              >
                <Copy className="h-4 w-4" aria-hidden /> Usar o build de {comp!.nome}
              </button>
            )}
            <p className="w-full text-xs text-dim" aria-live="polite">
              {aviso ?? (nMudancas ? `${nMudancas} habilidade${nMudancas === 1 ? "" : "s"} diferente${nMudancas === 1 ? "" : "s"} do build atual de ${ficha.nome}.` : `Igual ao build atual de ${ficha.nome}.`)}
            </p>
          </div>

          {CATEGORIAS.map(([k, rotulo]) => {
            const lista = cat.filter((h) => h.categoria === k);
            if (!lista.length) return null;
            const equipadas = lista.filter((h) => plano[h.id]?.e).length;
            return (
              <section key={k} aria-labelledby={`bp-${k}`}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id={`bp-${k}`} className="font-display text-2xl text-mist">{rotulo}</h2>
                  <p className="text-xs text-dim">
                    {equipadas} equipada{equipadas === 1 ? "" : "s"} no plano · {lista.length} na classe
                  </p>
                </div>
                <ul className="grid gap-px bg-tide/40 md:grid-cols-2 xl:grid-cols-3">
                  {lista.map((h) => {
                    const p = plano[h.id] ?? { n: h.nivel, e: equipada(h) };
                    const c = mesmaClasse ? compPorId.get(h.id) : undefined;
                    const alterada = mudou(h);
                    return (
                      <li key={h.id} className={cn("flex gap-3 bg-abyss p-3", alterada && "bg-gold/5")}>
                        <span className="relative shrink-0">
                          {h.icone ? (
                            // Ícone oficial da habilidade.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={h.icone} alt="" width={44} height={44} loading="lazy" referrerPolicy="no-referrer" className={cn("h-11 w-11 rounded border bg-night object-contain", p.e ? "border-gold" : "border-tide/60", p.n === 0 && "opacity-40 grayscale")} />
                          ) : (
                            <span className="block h-11 w-11 rounded border border-tide/60 bg-night" aria-hidden />
                          )}
                          {p.n === 0 && <Lock className="absolute -right-1 -bottom-1 h-3.5 w-3.5 text-dim" aria-hidden />}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="truncate text-sm text-mist" title={h.nome}>
                            {h.nome}
                          </p>
                          <p className="text-xs text-dim">
                            {h.nivelExigido !== null ? `Libera no nível ${h.nivelExigido} · ` : ""}
                            atual: {situacao(h)}
                          </p>
                          {c && (
                            <p className="text-xs text-aurora">
                              {comp!.nome}: {situacao(c)}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-3 pt-0.5">
                            <Contador valor={p.n} onMudar={(n) => mudar(h.id, { n })} rotulo={h.nome} />
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-fog">
                              <input type="checkbox" checked={p.e} onChange={(e) => mudar(h.id, { e: e.target.checked })} className="h-4 w-4 accent-[var(--color-gold)]" />
                              Equipada
                            </label>
                            {alterada && <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-gold">mudou</span>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          <RotacaoBuild key={versao} catalogo={cat} valor={rotacao} onMudar={setRotacao} />

          <p className="max-w-3xl text-xs leading-relaxed text-dim">
            A rotação é montada por quem faz o build: o jogo não publica rotações nem macros. O site oficial não informa o nível máximo de cada habilidade, quantas podem ficar equipadas nem o custo para subir. Por isso o planejador não limita nada: confira no jogo antes de gastar.
          </p>
        </>
      )}

      {salvos.length > 0 && (
        <section aria-labelledby="bp-salvos" className="border-t border-tide/60 pt-8">
          <h2 id="bp-salvos" className="mb-1 font-display text-2xl text-mist">Meus builds</h2>
          <p className="mb-4 text-sm text-fog">Salvos só neste navegador.</p>
          <ul className="divide-y divide-tide/40 border border-tide/50">
            {salvos.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <button type="button" onClick={() => abrir(s)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm text-mist hover:text-ember">{s.nome}</span>
                  <span className="block truncate text-xs text-dim">
                    {[s.classe, `a partir de ${s.personagem}`, new Date(s.em).toLocaleDateString("pt-BR")].filter(Boolean).join(" · ")}
                  </span>
                </button>
                <button type="button" onClick={() => abrir(s)} className="btn btn-ghost min-h-9 px-3 text-xs">
                  <Check className="h-4 w-4" aria-hidden /> Abrir
                </button>
                <button type="button" onClick={() => apagar(s.id)} className="btn btn-ghost min-h-9 px-2 text-xs" aria-label={`Apagar ${s.nome}`}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
