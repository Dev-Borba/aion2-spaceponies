import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, ExternalLink, Replace, Sparkles } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { corDoGrau } from "@/components/aion2/personagens/grau";
import { Container, PageHeader } from "@/components/ui/Section";
import { HttpError } from "@/lib/auth/guard";
import { buscaLigada, fichaDoPersonagem, lerPersonagemId, lerRegiao, lerServidor, type Equipamento, type Ficha } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ regiao: string; servidor: string; id: string }> };

async function carregar({ params }: Props): Promise<Ficha | string> {
  const p = await params;
  if (!buscaLigada()) notFound();
  try {
    return await fichaDoPersonagem(lerRegiao(p.regiao), lerServidor(p.servidor), lerPersonagemId(p.id));
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    return e instanceof HttpError ? e.message : "Não foi possível carregar o personagem agora.";
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const f = await carregar(props);
  return typeof f === "string" ? { title: "Personagem — AION 2" } : { title: `${f.nome} — AION 2`, description: `${f.classe} nível ${f.nivel ?? "?"} em ${f.servidor}.` };
}

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString("pt-BR"));

function Icone({ src, grau, size = 44 }: { src: string | null; grau?: string; size?: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" title={grau || undefined} className="shrink-0 rounded border-2 bg-night object-contain" style={{ borderColor: grau ? corDoGrau(grau) : undefined, width: size, height: size }} />
  ) : (
    <span className="shrink-0 rounded border-2 border-tide/60 bg-night" style={{ width: size, height: size }} aria-hidden />
  );
}

function ListaEquip({ itens }: { itens: Equipamento[] }) {
  return (
    <ul className="grid gap-px bg-tide/40 sm:grid-cols-2">
      {itens.map((e, i) => (
        <li key={`${e.ordem}-${i}`} className="flex items-center gap-3 bg-abyss p-3">
          <Icone src={e.icone} grau={e.grau} />
          <span className="min-w-0">
            <span className="block truncate text-sm text-mist" style={{ color: corDoGrau(e.grau) }}>
              {e.encantamento > 0 ? `+${e.encantamento} ` : ""}
              {e.nome}
            </span>
            <span className="block text-xs text-dim">
              {e.slot}
              {e.exceed > 0 ? `${e.slot ? " · " : ""}Exceder ${e.exceed}` : ""}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default async function FichaPage(props: Props) {
  const f = await carregar(props);
  if (typeof f === "string")
    return (
      <>
        <PageHeader kicker="AION 2 · Personagem" title="Personagem" />
        <Aion2Nav />
        <Container className="max-w-3xl py-12">
          <p role="alert" className="border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{f}</p>
          <Link href="/aion2/personagens" className="mt-4 inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar para a busca
          </Link>
        </Container>
      </>
    );

  const ativas = f.habilidades.filter((h) => h.categoria === "Active");
  const passivas = f.habilidades.filter((h) => h.categoria !== "Active");
  return (
    <>
      <PageHeader kicker="AION 2 · Personagem" title={f.nome} description={[f.classe, f.nivel !== null ? `nível ${f.nivel}` : "", f.servidor, f.raca].filter(Boolean).join(" · ")} />
      <Aion2Nav />
      <section className="py-10 md:py-14">
        <Container className="max-w-6xl space-y-10">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <Link href="/aion2/personagens" className="inline-flex items-center gap-1 text-ember hover:underline">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar para a busca
            </Link>
            <span className="flex flex-wrap items-center gap-4">
              <Link href={`/aion2/tools/comparador?a=${encodeURIComponent(`${f.regiao}~${f.serverId}~${f.id}`)}`} className="inline-flex items-center gap-1 text-ember hover:underline">
                <ArrowLeftRight className="h-4 w-4" aria-hidden /> Comparar equipamentos
              </Link>
              <Link href={`/aion2/tools/planejador?base=${encodeURIComponent(`${f.regiao}~${f.serverId}~${f.id}`)}`} className="inline-flex items-center gap-1 text-ember hover:underline">
                <Replace className="h-4 w-4" aria-hidden /> Planejar equipamento
              </Link>
              <Link href={`/aion2/tools/builds?p=${encodeURIComponent(`${f.regiao}~${f.serverId}~${f.id}`)}`} className="inline-flex items-center gap-1 text-ember hover:underline">
                <Sparkles className="h-4 w-4" aria-hidden /> Planejar build
              </Link>
              <a href={f.linkOficial} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-fog hover:text-mist">
                Ver na busca oficial <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            </span>
          </div>

          <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
            <div className="space-y-4">
              {f.imagem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.imagem} alt={`Retrato de ${f.nome}`} referrerPolicy="no-referrer" className="aspect-square w-full border border-tide/60 bg-night object-cover" />
              ) : null}
              <dl className="grid grid-cols-2 gap-px bg-tide/40 text-sm">
                {[
                  ["Poder de combate", num(f.poder)],
                  ["Nível de item", num(f.nivelItem)],
                  ["Legião", f.legiao || "—"],
                  ["Gênero", f.genero || "—"],
                ].map(([k, v]) => (
                  <div key={k} className="bg-abyss p-3">
                    <dt className="text-xs text-dim">{k}</dt>
                    <dd className="mt-0.5 font-medium text-mist">{v}</dd>
                  </div>
                ))}
              </dl>
              {f.titulo && (
                <p className="text-sm text-fog">
                  Título: <span style={{ color: corDoGrau(f.titulo.grau) }}>{f.titulo.nome}</span>
                  {f.titulos ? <span className="text-dim"> · {f.titulos.tem}/{f.titulos.total}</span> : null}
                </p>
              )}
              {(f.asa || f.pet) && (
                <ul className="space-y-2">
                  {f.asa && (
                    <li className="flex items-center gap-3 text-sm">
                      <Icone src={f.asa.icone} grau={f.asa.grau} size={36} />
                      <span>
                        <span className="block text-xs text-dim">Asas</span>
                        <span className="text-mist">{f.asa.encantamento > 0 ? `+${f.asa.encantamento} ` : ""}{f.asa.nome}</span>
                      </span>
                    </li>
                  )}
                  {f.pet && (
                    <li className="flex items-center gap-3 text-sm">
                      <Icone src={f.pet.icone} size={36} />
                      <span>
                        <span className="block text-xs text-dim">Pet</span>
                        <span className="text-mist">{f.pet.nome}{f.pet.nivel !== null ? ` · Nv. ${f.pet.nivel}` : ""}</span>
                      </span>
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="space-y-10">
              <section>
                <h2 className="hud-label mb-3">Equipamentos</h2>
                {f.equipamentos.length ? <ListaEquip itens={f.equipamentos} /> : <p className="text-sm text-dim">Nenhum equipamento informado.</p>}
              </section>

              {f.atributos.length > 0 && (
                <section>
                  <h2 className="hud-label mb-3">Atributos</h2>
                  <ul className="grid gap-px bg-tide/40 sm:grid-cols-2">
                    {f.atributos.map((a) => (
                      <li key={a.nome} className="bg-abyss p-3 text-sm">
                        <span className="flex justify-between gap-3">
                          <span className="text-fog">{a.nome}</span>
                          <span className="font-medium text-mist">{num(a.valor)}</span>
                        </span>
                        {a.efeitos.length > 0 && <span className="mt-0.5 block text-xs text-dim">{a.efeitos.join(" · ")}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {f.habilidades.length > 0 && (
                <section>
                  <h2 className="hud-label mb-3">Habilidades</h2>
                  {[["Ativas", ativas], ["Passivas e outras", passivas]].map(([titulo, lista]) =>
                    (lista as Ficha["habilidades"]).length ? (
                      <div key={titulo as string} className="mb-5">
                        <h3 className="mb-2 text-xs text-dim">{titulo as string}</h3>
                        <ul className="flex flex-wrap gap-2">
                          {(lista as Ficha["habilidades"]).map((h, i) => (
                            <li key={`${h.nome}-${i}`} className="flex items-center gap-2 border border-tide/50 bg-night/40 py-1 pl-1 pr-3 text-xs">
                              <Icone src={h.icone} size={28} />
                              <span className="text-mist">{h.nome}</span>
                              {h.nivel !== null && <span className="text-dim">Nv. {h.nivel}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </section>
              )}

              {f.daevanion.length > 0 && (
                <section>
                  <h2 className="hud-label mb-3">Daevanion</h2>
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {f.daevanion.map((d) => (
                      <li key={d.nome} className="text-sm">
                        <span className="flex justify-between text-fog">
                          <span>{d.nome}</span>
                          <span className="text-mist">{d.porcentagem}%</span>
                        </span>
                        <span className="mt-1 block h-1.5 bg-night">
                          <span className="block h-full bg-gold" style={{ width: `${Math.min(100, Math.max(0, d.porcentagem))}%` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {f.aparencia.length > 0 && (
                <section>
                  <h2 className="hud-label mb-3">Aparência</h2>
                  <ListaEquip itens={f.aparencia} />
                </section>
              )}
            </div>
          </div>
          <p className="text-xs text-dim">Dados da busca oficial do AION 2. Podem levar alguns minutos para atualizar aqui.</p>
        </Container>
      </section>
    </>
  );
}
