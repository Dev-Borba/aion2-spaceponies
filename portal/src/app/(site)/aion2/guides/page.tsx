import type { Metadata } from "next";
import Link from "next/link";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { Container, PageHeader } from "@/components/ui/Section";
import { guides } from "@/content/guides";

export const metadata: Metadata = { title: "Guias — AION 2", description: "Guias do portal, do Discord e, em breve, de PvE, PvP e iniciantes." };

export default function GuidesPage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Conhecimento" title="Guias" description="Tutoriais do portal e da MABEL. Guias de jogo (PvE, PvP, iniciantes) entram após curadoria da comunidade." />
      <Aion2Nav />
      <Container className="py-12 md:py-16">
        <ul className="divide-y divide-tide/60 border-y border-tide/60">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={`/aion2/guides/${g.slug}`} className="group grid gap-2 py-6 md:grid-cols-[8rem_1fr_auto] md:items-center md:gap-8">
                <span className="hud-label">{g.category}</span>
                <span>
                  <span className="block font-display text-2xl text-mist group-hover:text-ember">{g.title}</span>
                  <span className="mt-1 block text-sm text-fog">{g.summary}</span>
                </span>
                <time dateTime={g.updatedAt} className="font-mono text-xs text-dim">{new Date(g.updatedAt + "T12:00:00").toLocaleDateString("pt-BR")}</time>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </>
  );
}
