import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { Container, PageHeader } from "@/components/ui/Section";
import { classesComDados, estatisticasDaClasse, type EstatHabilidade } from "@/lib/aion2/habilidades";
import { classesPorPc } from "@/lib/aion2/official";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Habilidades dos jogadores — AION 2", description: "O que os jogadores de cada classe de AION 2 equipam e em que nível, a partir dos personagens lidos pelo site." };
export const dynamic = "force-dynamic";

const NIVEIS = [30, 40, 45];
const CATEGORIAS: [string, string][] = [
  ["Active", "Ativas"],
  ["Passive", "Passivas"],
  ["Dp", "Stigma"],
];
const pct = (n: number, de: number) => (de ? Math.round((n / de) * 100) : 0);

type Props = { searchParams: Promise<{ classe?: string; nivel?: string }> };

function Linha({ h, total }: { h: EstatHabilidade; total: number }) {
  const eq = pct(h.equiparam, total);
  return (
    <tr className="align-middle">
      <th scope="row" className="py-2 pr-3 font-normal">
        <span className="flex items-center gap-3">
          {h.icone ? (
            // Ícone oficial da habilidade.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={h.icone} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded border border-tide/60 bg-night object-contain" />
          ) : (
            <span className="h-9 w-9 shrink-0 rounded border border-tide/60 bg-night" aria-hidden />
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm text-mist">{h.nome}</span>
            {h.nivelExigido !== null && <span className="block text-xs text-dim">Libera no nível {h.nivelExigido}</span>}
          </span>
        </span>
      </th>
      <td className="w-40 py-2 pr-3">
        <span className="flex items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded bg-deep" aria-hidden>
            <span className="block h-full rounded bg-gold" style={{ width: `${eq}%` }} />
          </span>
          <span className="w-10 text-right font-mono text-sm tabular-nums text-mist">{eq}%</span>
        </span>
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-right font-mono text-sm tabular-nums text-fog">{pct(h.aprenderam, total)}%</td>
      <td className="whitespace-nowrap py-2 pr-3 text-right font-mono text-sm tabular-nums text-mist">{h.nivelMedio?.toLocaleString("pt-BR") ?? "—"}</td>
      <td className="whitespace-nowrap py-2 pr-3 text-right font-mono text-sm tabular-nums text-fog">{h.nivelComum ?? "—"}</td>
      <td className="whitespace-nowrap py-2 text-right font-mono text-sm tabular-nums text-fog">{h.nivelMax ?? "—"}</td>
    </tr>
  );
}

export default async function HabilidadesPage({ searchParams }: Props) {
  const sp = await searchParams;
  // Todas as classes do jogo (lista oficial), com ou sem personagens lidos.
  const [comDados, oficiais] = await Promise.all([classesComDados().catch(() => []), classesPorPc("la").catch(() => new Map<number | null, string>())]);
  const contagem = new Map(comDados.map((c) => [c.classe, c.personagens]));
  const nomes = [...new Set([...oficiais.values(), ...contagem.keys()].filter(Boolean))];
  const classes = nomes.map((c) => ({ classe: c, personagens: contagem.get(c) ?? 0 }));
  const classe = classes.find((c) => c.classe === sp.classe)?.classe ?? [...classes].sort((a, b) => b.personagens - a.personagens)[0]?.classe ?? "";
  const nivel = NIVEIS.includes(Number(sp.nivel)) ? Number(sp.nivel) : 40;
  const est = classe && contagem.get(classe) ? await estatisticasDaClasse(classe, nivel).catch(() => null) : null;
  const url = (c: string, n: number) => `/aion2/tools/habilidades?${new URLSearchParams({ classe: c, nivel: String(n) })}`;
  const ordenadas = [...classes].sort((a, b) => a.classe.localeCompare(b.classe, "pt-BR"));

  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Habilidades dos jogadores" description="Veja, classe por classe, quais habilidades os jogadores equipam e em que nível deixam cada uma. Os números vêm dos personagens que o site já leu." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-6xl space-y-8">
          <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
          </Link>

          {!classes.length || !comDados.length ? (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">Ainda não lemos personagens suficientes. Os números aparecem aqui conforme a coleta avança e as fichas são abertas no site.</p>
          ) : (
            <>
              <nav aria-label="Classe" className="flex flex-wrap gap-2">
                {ordenadas.map((c) => (
                  <Link key={c.classe} href={url(c.classe, nivel)} aria-current={c.classe === classe ? "page" : undefined} className={cn("border px-3 py-2 text-sm transition-colors", c.classe === classe ? "border-gold bg-gold/10 text-mist" : "border-tide/60 text-fog hover:border-gold/60 hover:text-mist")}>
                    {c.classe}
                    <span className={cn("ml-1.5 font-mono text-[11px] tabular-nums", c.personagens ? "text-dim" : "text-dim/60")}>{c.personagens}</span>
                  </Link>
                ))}
              </nav>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-dim">Personagens a partir do nível</span>
                {NIVEIS.map((n) => (
                  <Link key={n} href={url(classe, n)} aria-current={n === nivel ? "page" : undefined} className={cn("border px-2.5 py-1 font-mono tabular-nums", n === nivel ? "border-gold text-mist" : "border-tide/60 text-fog hover:text-mist")}>
                    {n}
                  </Link>
                ))}
              </div>

              {!est && classe && (
                <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">Ainda não lemos nenhum personagem de {classe}. A coleta lê um personagem a cada 2 minutos e dá prioridade às classes com menos dados; os números aparecem aqui assim que chegarem.</p>
              )}
              {est && (
                <p className="text-sm text-fog">
                  <strong className="text-mist">{est.personagens}</strong> {est.personagens === 1 ? "personagem" : "personagens"} de {est.classe} a partir do nível {nivel}.
                  {est.personagens > 0 && est.personagens < 30 && " Ainda é uma amostra pequena: os números mudam bastante com novos personagens."}
                </p>
              )}

              {est && est.personagens > 0 &&
                CATEGORIAS.map(([k, rotulo]) => {
                  const lista = est.habilidades.filter((h) => h.categoria === k).sort((a, b) => b.equiparam - a.equiparam || b.aprenderam - a.aprenderam || a.nome.localeCompare(b.nome, "pt-BR"));
                  if (!lista.length) return null;
                  return (
                    <section key={k} aria-labelledby={`hb-${k}`}>
                      <h2 id={`hb-${k}`} className="mb-3 font-display text-2xl text-mist">{rotulo}</h2>
                      <div className="overflow-x-auto border border-tide/50" data-lenis-prevent>
                        <table className="w-full min-w-[40rem] text-left">
                          <thead className="border-b border-tide text-xs text-dim">
                            <tr>
                              <th scope="col" className="py-2 pr-3 pl-3 font-normal">Habilidade</th>
                              <th scope="col" className="py-2 pr-3 font-normal">Equipam</th>
                              <th scope="col" className="py-2 pr-3 text-right font-normal">Aprenderam</th>
                              <th scope="col" className="py-2 pr-3 text-right font-normal">Nível médio</th>
                              <th scope="col" className="py-2 pr-3 text-right font-normal">Mais comum</th>
                              <th scope="col" className="py-2 pr-3 text-right font-normal">Maior</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-tide/30 [&_th]:pl-3 [&_td:last-child]:pr-3">
                            {lista.map((h) => (
                              <Linha key={h.id} h={h} total={est.personagens} />
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })}
            </>
          )}

          <p className="max-w-3xl text-xs leading-relaxed text-dim">
            Não é uma regra do jogo nem uma recomendação: é o que os personagens lidos pelo site estão usando. Habilidade sem aprender ou no nível 0 não conta. O nível médio e o mais comum consideram só quem aprendeu. Atualiza a cada 10 minutos.
          </p>
        </Container>
      </section>
    </>
  );
}
