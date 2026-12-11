import type { Metadata } from "next";
import Link from "next/link";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { ClassCrest } from "@/components/aion2/ClassCrest";
import { Container, PageHeader } from "@/components/ui/Section";
import { archetypeLabel, classes } from "@/content/classes";

export const metadata: Metadata = { title: "Classes — AION 2", description: "As 8 classes de AION 2: função no grupo, estilo de combate e características de cada uma." };

export default function ClassesPage() {
  return (
    <>
      <PageHeader kicker="AION 2" title="Classes" description="Oito caminhos para um Daeva. Conheça a função e o estilo de cada classe e escolha o seu." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-10">
          <ul className="grid gap-px bg-tide/50 sm:grid-cols-2 xl:grid-cols-4">
            {classes.map((c) => (
              <li key={c.slug} className="bg-abyss">
                <Link href={`/aion2/classes/${c.slug}`} className="group flex h-full flex-col p-6 transition-colors hover:bg-night md:p-7">
                  <ClassCrest c={c} className="w-24 transition-transform duration-500 group-hover:scale-110" />
                  <span className="hud-label mt-6" style={{ color: c.accent }}>
                    {archetypeLabel[c.archetype] === c.role ? c.role : `${archetypeLabel[c.archetype]} · ${c.role}`}
                  </span>
                  <span className="mt-2 font-display text-2xl text-mist group-hover:text-ember">{c.name}</span>
                  <span className="mt-3 flex-1 text-sm leading-relaxed text-fog">{c.summary}</span>
                  <span className="mt-6 text-sm text-ember opacity-80 group-hover:opacity-100">Ver classe →</span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
