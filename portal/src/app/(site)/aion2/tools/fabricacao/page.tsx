import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { CraftingCalculator } from "@/components/aion2/fabricacao/Fabricacao";
import { Container, PageHeader } from "@/components/ui/Section";

export const metadata: Metadata = { title: "Crafting Calculator — AION 2", description: "Etapas, materiais e taxa para fabricar um item de AION 2, com as receitas cadastradas pela staff." };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ r?: string; q?: string }> };

export default async function FabricacaoPage({ searchParams }: Props) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Crafting Calculator" description="Escolha o item e a quantidade: veja cada etapa da fabricação, na ordem, os materiais básicos e a taxa em Kinah." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-5xl space-y-8">
          <div className="flex flex-wrap justify-between gap-3">
            <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
            </Link>
            <Link href="/aion2/tools/receitas" className="text-sm text-ember hover:underline">Ver todas as receitas</Link>
          </div>
          <CraftingCalculator inicial={{ r: typeof sp.r === "string" ? sp.r : undefined, q: typeof sp.q === "string" ? sp.q : undefined }} />
          <p className="max-w-2xl text-xs leading-relaxed text-dim">Usa as receitas cadastradas pela staff do site (o jogo não publica receitas). Não conta chance de falha.</p>
        </Container>
      </section>
    </>
  );
}
