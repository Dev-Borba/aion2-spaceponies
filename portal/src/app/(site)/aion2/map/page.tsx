import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { MapLoader } from "@/components/aion2/MapLoader";
import { Container, PageHeader } from "@/components/ui/Section";
import { MAPA_EM_MANUTENCAO } from "@/content/map";

export const metadata: Metadata = { title: "Mapa — AION 2", description: "Mapa do AION 2 feito pela comunidade: NPCs, bosses, recursos, missões e pontos de interesse marcados por quem joga." };

export default function MapPage() {
  return (
    <>
      <PageHeader
        kicker="AION 2 · Ferramenta"
        title="Mapa"
        description={
          MAPA_EM_MANUTENCAO
            ? "O mapa do jogo marcado pela comunidade está em manutenção e volta em breve."
            : "O mapa do jogo marcado pela comunidade: bosses, NPCs, recursos, missões e pontos de interesse. Filtre, pesquise, aproxime e marque o que você encontrar."
        }
      />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="space-y-8">
          {MAPA_EM_MANUTENCAO ? (
            <div role="status" className="mx-auto flex max-w-2xl flex-col items-center gap-4 border border-gold/30 bg-gold/5 px-6 py-12 text-center">
              <Wrench className="h-8 w-8 text-gold" aria-hidden />
              <p className="hud-label !text-gold">Em manutenção</p>
              <h2 className="font-display text-2xl text-mist">O mapa está passando por ajustes</h2>
              <p className="max-w-md text-sm leading-relaxed text-fog">
                Estamos mexendo no mapa e nos pontos marcados. Ele volta assim que estiver pronto. Os pontos já marcados não foram apagados.
              </p>
            </div>
          ) : (
            <>
              <MapLoader />
              <p className="max-w-2xl text-xs leading-relaxed text-dim">
                O AION 2 não publica um mapa oficial. O mapa de cada região é tirado do próprio jogo e os pontos são marcados por quem joga. Confira no jogo em caso de dúvida.
              </p>
            </>
          )}
        </Container>
      </section>
    </>
  );
}
