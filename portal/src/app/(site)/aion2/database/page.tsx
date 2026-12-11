import type { Metadata } from "next";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { DatabaseExplorer } from "@/components/aion2/DatabaseExplorer";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";
import { dbEntries } from "@/content/database";

export const metadata: Metadata = { title: "Database — AION 2", description: "Base de conhecimento pesquisável: equipamentos, armas, armaduras, materiais, NPCs, monstros, missões, habilidades e crafting." };

export default function DatabasePage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Conhecimento" title="Database" description="Pesquise equipamentos, materiais, consumíveis, NPCs, monstros, bosses, missões, habilidades e receitas." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-8">
          <DemoNotice>As entradas atuais são <strong>demonstrativas</strong>. A estrutura (schema, busca, filtros e páginas individuais) está pronta para importar dados de fontes autorizadas.</DemoNotice>
          <DatabaseExplorer entries={dbEntries} />
        </Container>
      </section>
    </>
  );
}
