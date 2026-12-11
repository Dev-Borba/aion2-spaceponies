import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { ClassCrest } from "@/components/aion2/ClassCrest";
import { Container, PageHeader } from "@/components/ui/Section";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { archetypeLabel, classes } from "@/content/classes";

export const generateStaticParams = () => classes.map((c) => ({ slug: c.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = classes.find((x) => x.slug === slug);
  return c ? { title: `${c.name} — Classes`, description: c.summary } : { title: "Classe" };
}

export default async function ClassPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const i = classes.findIndex((x) => x.slug === slug);
  if (i < 0) notFound();
  const c = classes[i];
  const prev = classes[(i - 1 + classes.length) % classes.length];
  const next = classes[(i + 1) % classes.length];
  return (
    <>
      <PageHeader kicker={`Classe · ${archetypeLabel[c.archetype]}`} title={c.name} description={c.summary} />
      <Aion2Nav />
      <Container className="py-12 md:py-16">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <div className="flex items-center gap-8">
              <ClassCrest c={c} className="w-28 shrink-0 md:w-32" />
              <div>
                <p className="hud-label" style={{ color: c.accent }}>Função</p>
                <p className="mt-2 font-display text-3xl text-mist">{c.role}</p>
              </div>
            </div>
            <h2 className="hud-label mt-12">Características</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {c.traits.map((t) => (
                <li key={t} className="border px-3 py-1.5 text-sm text-fog" style={{ borderColor: `color-mix(in srgb, ${c.accent} 45%, transparent)` }}>
                  {t}
                </li>
              ))}
            </ul>

            <section className="mt-12 border border-tide/60 bg-night/40 p-6">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold text-mist">Ainda não no portal</h2>
                <StatusBadge status="awaiting-data" />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-fog">
                Habilidades, Stigmas, equipamentos e builds da classe vão aparecer aqui assim que o banco de dados do portal estiver pronto. Não publicamos números ou habilidades sem conferir.
              </p>
            </section>
          </div>

          <div>
            <h2 className="hud-label mb-4">Outras classes</h2>
            <ul className="grid grid-cols-4 gap-px bg-tide/50">
              {classes.map((o) => (
                <li key={o.slug} className="bg-abyss">
                  <Link href={`/aion2/classes/${o.slug}`} aria-current={o.slug === c.slug ? "page" : undefined} className={`flex flex-col items-center gap-2 p-3 text-center text-xs transition-colors hover:bg-night ${o.slug === c.slug ? "bg-night text-mist" : "text-dim hover:text-fog"}`}>
                    <ClassCrest c={o} className="w-12" />
                    {o.name}
                  </Link>
                </li>
              ))}
            </ul>

            <nav className="mt-8 grid grid-cols-2 gap-px bg-tide/50 text-sm" aria-label="Outras classes">
              <Link href={`/aion2/classes/${prev.slug}`} className="bg-abyss p-4 text-fog hover:bg-night hover:text-ember">
                <span className="hud-label block">Anterior</span>← {prev.name}
              </Link>
              <Link href={`/aion2/classes/${next.slug}`} className="bg-abyss p-4 text-right text-fog hover:bg-night hover:text-ember">
                <span className="hud-label block">Próxima</span>
                {next.name} →
              </Link>
            </nav>
            <Link href="/aion2/classes" className="mt-6 inline-block text-sm text-ember">← Todas as classes</Link>
          </div>
        </div>
      </Container>
    </>
  );
}
