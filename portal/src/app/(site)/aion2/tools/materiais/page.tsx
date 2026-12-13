import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { CalculadoraMateriais } from "@/components/aion2/fabricacao/Fabricacao";
import { Container, PageHeader } from "@/components/ui/Section";

export const metadata: Metadata = { title: "Calculadora de materiais — AION 2", description: "Total de materiais e Kinah para um objetivo de fabricação em AION 2, descontando o que você já tem." };

export default function MateriaisPage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Calculadora de materiais" description="Monte seu objetivo com um ou mais itens, diga o que você já tem e veja o que ainda falta juntar, com a taxa total." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-7xl space-y-8">
          <div className="flex flex-wrap justify-between gap-3">
            <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
            </Link>
            <Link href="/aion2/tools/receitas" className="text-sm text-ember hover:underline">Ver todas as receitas</Link>
          </div>
          <CalculadoraMateriais />
          <p className="max-w-2xl text-xs leading-relaxed text-dim">Usa as receitas cadastradas pela staff do site (o jogo não publica receitas). Não conta chance de falha.</p>
        </Container>
      </section>
    </>
  );
}
