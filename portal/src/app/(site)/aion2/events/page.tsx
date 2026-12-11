import type { Metadata } from "next";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { EventTracker } from "@/components/aion2/EventTracker";
import { Container, PageHeader } from "@/components/ui/Section";
import { getEvents } from "@/lib/data/events";

export const metadata: Metadata = { title: "Event Tracker — AION 2", description: "Bosses de campo, Fenda do Espaço-Tempo, Cerco do Artefato, Campo de Batalha, Shugo e resets de AION 2 com contagem regressiva, servidor e fuso horário." };
export const revalidate = 60;

export default async function EventsPage() {
  const { events, source } = await getEvents();
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Event Tracker" description="Bosses de campo, Fenda, Cerco do Artefato, Campo de Batalha, Shugo e resets — no seu fuso horário, para o servidor América do Sul ou Global." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container>
          <EventTracker events={events} source={source} />
        </Container>
      </section>
    </>
  );
}
