import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageHeader, SectionHeading } from "@/components/ui/Section";
import { Reveal } from "@/components/ui/Reveal";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "SpacePonies", description: "A comunidade SpacePonies: história, recrutamento, eventos, organização, galeria e Discord oficial." };

/** Campos da legião: preencha com a liderança — nada é inventado aqui. */
const legion: [string, string][] = [
  ["Jogo", "AION 2"],
  ["Região", "SA"],
  ["Servidor", "A definir pela liderança"],
  ["Facção", "A definir pela liderança"],
  ["Liderança", "A definir pela liderança"],
  ["Recrutamento", "Consulte o Discord oficial"],
];

const gallery = [
  { src: "/media/intro/poster.webp?v=2", alt: "Primeiro quadro do vídeo da MABEL", w: 1280, h: 720 },
  { src: "/media/images/aion-bg.webp", alt: "Céu de constelações sobre montanhas douradas", w: 1600, h: 900 },
  { src: "/media/intro/last-frame.webp?v=2", alt: "Último quadro do vídeo da MABEL", w: 1280, h: 720 },
];

export default function SpacePoniesPage() {
  return (
    <>
      <PageHeader kicker="Comunidade" title="SpacePonies" description="A comunidade onde a MABEL nasceu — e que ela ajuda a organizar todos os dias.">
        {site.communityDiscordUrl ? (
          <a href={site.communityDiscordUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Entrar no Discord oficial</a>
        ) : (
          <span className="btn btn-primary" aria-disabled="true">Convite do Discord em breve</span>
        )}
        <Link href="/spaceponies/legiao" className="btn btn-ghost">Ranking da legião</Link>
      </PageHeader>

      <Container className="grid gap-16 py-16 md:py-24 lg:grid-cols-[1.2fr_0.8fr]">
        <Reveal>
          <SectionHeading kicker="Apresentação" title="Uma legião com companhia." />
          <div className="prose-mabel mt-6">
            <p>SpacePonies é uma comunidade de jogadores de AION 2 que valoriza organização, presença nos eventos e um ambiente acolhedor para quem chega.</p>
            <p>A MABEL é parte dessa identidade: a mascote que dá as boas-vindas, lembra dos eventos e mantém todos no mesmo ritmo.</p>
          </div>
        </Reveal>
        <aside className="frame h-fit p-6">
          <h2 className="hud-label">Informações da legião</h2>
          <dl className="mt-4 divide-y divide-tide/60">
            {legion.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-3 text-sm">
                <dt className="text-fog">{k}</dt>
                <dd className="text-right text-mist">{v}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </Container>

      <section className="border-y border-tide/60 bg-night/40 py-16 md:py-24">
        <Container className="grid gap-12 md:grid-cols-3">
          <div>
            <h2 className="hud-label">História</h2>
            <p className="mt-3 text-sm leading-relaxed text-fog">Espaço reservado para a linha do tempo da comunidade, escrita pela liderança.</p>
          </div>
          <div>
            <h2 className="hud-label">Recrutamento</h2>
            <p className="mt-3 text-sm leading-relaxed text-fog">Requisitos, processo e contato serão publicados pela liderança. Enquanto isso, fale com a equipe no Discord.</p>
          </div>
          <div>
            <h2 className="hud-label">Eventos e organização</h2>
            <p className="mt-3 text-sm leading-relaxed text-fog">A agenda da legião usa o Event Tracker e os alertas da MABEL. Cargos e funções serão listados aqui.</p>
          </div>
        </Container>
      </section>

      <section className="py-16 md:py-24">
        <Container>
          <SectionHeading kicker="Galeria" title="Momentos e arte" />
          <ul className="mt-10 grid gap-3 md:grid-cols-3">
            {gallery.map((g) => (
              <li key={g.src} className="overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.src} alt={g.alt} width={g.w} height={g.h} loading="lazy" className="aspect-video h-auto w-full object-cover transition-transform duration-700 hover:scale-105" />
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
