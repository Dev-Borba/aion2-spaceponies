import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { EquipmentPlanner } from "@/components/aion2/personagens/EquipmentPlanner";
import { Container, PageHeader } from "@/components/ui/Section";
import { buscaLigada } from "@/lib/aion2/official";

export const metadata: Metadata = { title: "Equipment Planner — AION 2", description: "Veja o conjunto de um personagem de AION 2, troque itens por outros da mesma classe e compare a soma dos atributos." };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ base?: string; t?: string | string[] }> };

export default async function PlanejadorPage({ searchParams }: Props) {
  const sp = await searchParams;
  const trocas = (Array.isArray(sp.t) ? sp.t : sp.t ? [sp.t] : []).slice(0, 30);
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Equipment Planner" description="Veja o conjunto que um personagem usa e teste outros itens da mesma classe, no encantamento que quiser. A soma dos atributos mostra o que muda." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-7xl space-y-8">
          <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
          </Link>
          {buscaLigada() ? (
            <EquipmentPlanner inicialBase={typeof sp.base === "string" ? sp.base : undefined} inicialTrocas={trocas} />
          ) : (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">O planejador está desligado no momento.</p>
          )}
          <p className="max-w-2xl text-xs leading-relaxed text-dim">
            A lista de itens é montada com o que aparece nos personagens do jogo, com os atributos da ficha oficial, e cresce aos poucos. Podem levar alguns minutos para atualizar aqui.
          </p>
        </Container>
      </section>
    </>
  );
}
