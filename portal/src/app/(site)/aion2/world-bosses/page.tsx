import type { Metadata } from "next";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { WorldBossTracker } from "@/components/aion2/WorldBossTracker";
import { Container, PageHeader } from "@/components/ui/Section";
import { getEvents } from "@/lib/data/events";
import { worldBosses } from "@/content/bosses";
import { ScheduleSourceNote } from "@/components/aion2/EventTracker";

export const metadata: Metadata = { title: "World Boss Tracker — AION 2", description: "Próximos surgimentos, contagem regressiva e notificações dos bosses de campo de AION 2." };
export const revalidate = 60;

export default async function WorldBossesPage() {
  const { events, source } = await getEvents();
  const demo = worldBosses.some((b) => b.demo);
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="World Boss Tracker" description="Próximo surgimento, contagem regressiva e notificações no navegador para os bosses de campo." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-8">
          <ScheduleSourceNote source={source} className="max-w-3xl border-l-2 border-gold/60 pl-4 !text-sm" />
          <WorldBossTracker bosses={worldBosses} events={events} demo={demo} />
          <p className="text-xs text-dim">As notificações do navegador funcionam enquanto o portal estiver aberto. Para avisos no Discord, configure a MABEL no dashboard.</p>
        </Container>
      </section>
    </>
  );
}
