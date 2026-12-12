import type { Metadata } from "next";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { MapLoader } from "@/components/aion2/MapLoader";
import { Container, PageHeader } from "@/components/ui/Section";

export const metadata: Metadata = { title: "Mapa — AION 2", description: "Mapa do AION 2 feito pela comunidade: NPCs, bosses, recursos, missões e pontos de interesse marcados por quem joga." };

export default function MapPage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Mapa" description="O mapa do jogo marcado pela comunidade: bosses, NPCs, recursos, missões e pontos de interesse. Filtre, pesquise, aproxime e marque o que você encontrar." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-8">
          <MapLoader />
          <p className="max-w-2xl text-xs leading-relaxed text-dim">
            O AION 2 não publica um mapa oficial. Os prints das regiões são tirados do jogo pela staff da SpacePonies e os pontos são marcados pelos membros. Confira no jogo em caso de dúvida.
          </p>
        </Container>
      </section>
    </>
  );
}
