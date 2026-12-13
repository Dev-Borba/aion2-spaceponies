import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { ListaReceitas } from "@/components/aion2/fabricacao/Fabricacao";
import { Container, PageHeader } from "@/components/ui/Section";

export const metadata: Metadata = { title: "Receitas — AION 2", description: "Receitas de fabricação de AION 2 cadastradas pela staff da SpacePonies." };

export default function ReceitasPage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Receitas" description="As receitas de fabricação que a staff da SpacePonies cadastrou. São elas que o Crafting Calculator e a Calculadora de materiais usam." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-6xl space-y-8">
          <Link href="/aion2/tools" className="inline-flex items-center gap-1 text-sm text-ember hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Ferramentas
          </Link>
          <ListaReceitas />
          <p className="max-w-2xl text-xs leading-relaxed text-dim">O jogo não publica receitas. Estas foram cadastradas pela staff do site; confira no jogo se algo mudou.</p>
        </Container>
      </section>
    </>
  );
}
