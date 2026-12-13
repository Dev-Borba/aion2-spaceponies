import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { BuildPlanner } from "@/components/aion2/personagens/BuildPlanner";
import { Container, PageHeader } from "@/components/ui/Section";
import { buscaLigada } from "@/lib/aion2/official";

export const metadata: Metadata = { title: "Build Planner — AION 2", description: "Planeje o build de uma classe de AION 2 a partir de um personagem real: níveis e habilidades equipadas, para salvar e compartilhar." };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ p?: string; b?: string; n?: string; c?: string; r?: string }> };
const um = (v: unknown) => (typeof v === "string" ? v.slice(0, 2000) : undefined);

export default async function BuildsPage({ searchParams }: Props) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Build Planner" description="Comece pelo build de um personagem real, mude os níveis e o que fica equipado, salve e compartilhe o link." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-7xl space-y-8">
          <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
          </Link>
          {buscaLigada() ? (
            <BuildPlanner inicial={{ p: um(sp.p), b: um(sp.b), n: um(sp.n), c: um(sp.c), r: um(sp.r) }} />
          ) : (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">O Build Planner está desligado no momento.</p>
          )}
          <p className="max-w-2xl text-xs leading-relaxed text-dim">
            As habilidades, ícones e níveis exigidos são os da ficha oficial do personagem escolhido e podem levar alguns minutos para atualizar aqui.
          </p>
        </Container>
      </section>
    </>
  );
}
