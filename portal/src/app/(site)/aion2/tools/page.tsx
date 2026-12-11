import type { Metadata } from "next";
import Link from "next/link";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { ActivityJournal } from "@/components/aion2/ActivityJournal";
import { Container, PageHeader, SectionHeading } from "@/components/ui/Section";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { tools } from "@/content/tools";

export const metadata: Metadata = { title: "Ferramentas — AION 2", description: "Event Tracker, World Boss Tracker, diário de atividades e futuras calculadoras e planejadores." };

export default function ToolsPage() {
  return (
    <>
      <PageHeader kicker="AION 2" title="Ferramentas" description="O que já funciona está liberado. O que depende de dados oficiais aparece como implementação futura, com o motivo." />
      <Aion2Nav />
      <Container className="py-12 md:py-16">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-tide text-dim">
            <tr>
              <th scope="col" className="py-3 pr-4 font-normal">Ferramenta</th>
              <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell">Descrição</th>
              <th scope="col" className="hidden py-3 pr-4 font-normal lg:table-cell">Depende de</th>
              <th scope="col" className="py-3 text-right font-normal">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tide/50">
            {tools.map((t) => (
              <tr key={t.id}>
                <td className="py-4 pr-4">{t.href ? <Link href={t.href} className="text-mist hover:text-ember">{t.name}</Link> : <span className="text-fog">{t.name}</span>}</td>
                <td className="hidden py-4 pr-4 text-fog md:table-cell">{t.description}</td>
                <td className="hidden py-4 pr-4 text-dim lg:table-cell">{t.needs ?? "—"}</td>
                <td className="py-4 text-right"><StatusBadge status={t.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Container>
      <section id="diario" className="scroll-mt-32 border-t border-tide/60 bg-night/40 py-16 md:py-24">
        <Container>
          <SectionHeading kicker="Ferramenta" title="Diário de atividades" description="Monte seu checklist diário e semanal. Fica salvo apenas neste navegador e reinicia sozinho a cada período." />
          <div className="mt-10">
            <ActivityJournal />
          </div>
        </Container>
      </section>
    </>
  );
}
