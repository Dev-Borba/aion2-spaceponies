import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { EquipmentCompare } from "@/components/aion2/personagens/EquipmentCompare";
import { Container, PageHeader } from "@/components/ui/Section";
import { buscaLigada } from "@/lib/aion2/official";

export const metadata: Metadata = { title: "Comparador de equipamentos — AION 2", description: "Escolha dois personagens de AION 2 e compare os equipamentos e atributos, slot por slot." };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ a?: string; b?: string }> };

export default async function ComparadorPage({ searchParams }: Props) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Comparador de equipamentos" description="Escolha dois personagens e veja, slot por slot, a diferença de atributos entre os itens que cada um está usando." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-6xl space-y-8">
          <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
          </Link>
          {buscaLigada() ? (
            <EquipmentCompare inicialA={typeof sp.a === "string" ? sp.a : undefined} inicialB={typeof sp.b === "string" ? sp.b : undefined} />
          ) : (
            <p className="border border-tide/60 bg-night/40 px-4 py-3 text-sm text-fog">O comparador está desligado no momento.</p>
          )}
          <p className="max-w-2xl text-xs leading-relaxed text-dim">
            Os itens e atributos são os que aparecem na ficha oficial de cada personagem e podem levar alguns minutos para atualizar aqui.
          </p>
        </Container>
      </section>
    </>
  );
}
