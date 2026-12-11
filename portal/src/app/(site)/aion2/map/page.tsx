import type { Metadata } from "next";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { MapLoader } from "@/components/aion2/MapLoader";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";

export const metadata: Metadata = { title: "Mapa interativo — AION 2", description: "NPCs, bosses, recursos, missões e pontos de interesse com filtros, zoom, pesquisa e marcadores pessoais." };

export default function MapPage() {
  return (
    <>
      <PageHeader kicker="AION 2 · Ferramenta" title="Mapa interativo" description="Filtre por categoria, pesquise, aproxime e crie seus próprios marcadores." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-8">
          <DemoNotice>Mapa, regiões e coordenadas <strong>demonstrativos</strong>. Serão substituídos pelos mapas e coordenadas reais quando disponíveis.</DemoNotice>
          <MapLoader />
        </Container>
      </section>
    </>
  );
}
