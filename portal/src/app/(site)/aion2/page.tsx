import type { Metadata } from "next";
import Link from "next/link";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { EventTracker } from "@/components/aion2/EventTracker";
import { Container, PageHeader, SectionHeading } from "@/components/ui/Section";
import { DemoNotice, StatusBadge } from "@/components/ui/StatusBadge";
import { getEvents } from "@/lib/data/events";
import { site } from "@/lib/site";
import { worldBosses } from "@/content/bosses";
import { newsKindLabel } from "@/content/news";
import { getAllNews } from "@/lib/data/official-news";
import { NewsAnchor, newsDate } from "@/components/ui/NewsAnchor";
import { guides } from "@/content/guides";
import { tools } from "@/content/tools";

export const metadata: Metadata = { title: "AION 2", description: "Hub de AION 2: eventos, World Bosses, Abismo, classes, database, mapa, guias e ferramentas." };
export const revalidate = 60;

export default async function Aion2Page() {
  const { events, source } = await getEvents();
  const { items: news } = await getAllNews();
  const abyss = events.filter((e) => e.category === "abyss" && e.region === site.defaultRegion);
  return (
    <>
      <PageHeader kicker="Universo" title="AION 2" description="O hub da comunidade para acompanhar eventos, preparar a legião e consultar o conhecimento do jogo." />
      <Aion2Nav />

      <section className="py-16 md:py-24">
        <Container className="grid gap-14 lg:grid-cols-[1fr_1fr]">
          <div>
            <SectionHeading kicker="Sobre o jogo" title="Informações gerais" />
            <div className="prose-mabel mt-6">
              <p>AION 2 é o MMORPG da NCSOFT que dá continuidade à franquia AION. Este hub organiza o que a comunidade precisa no dia a dia — e indica a fonte de cada informação.</p>
              <p>Dados de jogo (classes, itens, horários) só são publicados aqui quando vierem de fontes oficiais ou autorizadas; o mapa é marcado pela própria comunidade. Até lá, as áreas exibem estruturas e exemplos rotulados.</p>
            </div>
          </div>
          <div>
            <SectionHeading kicker="Próximos eventos" title="Agenda" />
            <div className="mt-6">
              <EventTracker events={events} source={source} compact />
            </div>
          </div>
        </Container>
      </section>

      <section className="border-y border-tide/60 bg-night/40 py-16 md:py-24">
        <Container className="grid gap-14 md:grid-cols-3">
          <div>
            <h2 className="hud-label">World Bosses</h2>
            <ul className="mt-4 space-y-3">
              {worldBosses.map((b) => (
                <li key={b.slug}>
                  <Link href={`/aion2/world-bosses/${b.slug}`} className="text-mist hover:text-ember">
                    {b.name}
                  </Link>
                  <p className="text-xs text-dim">{b.location ?? "Local ainda não catalogado"}</p>
                </li>
              ))}
            </ul>
            <Link href="/aion2/world-bosses" className="mt-5 inline-block text-sm text-ember">Ver tracker →</Link>
          </div>
          <div>
            <h2 className="hud-label">Eventos do Abismo</h2>
            <ul className="mt-4 space-y-3">
              {abyss.map((e) => (
                <li key={e.id} className="text-mist">
                  {e.name}
                  <p className="text-xs text-dim">{e.demo ? "Dado demonstrativo" : e.notes ?? e.source?.label}</p>
                </li>
              ))}
            </ul>
            <Link href="/aion2/events" className="mt-5 inline-block text-sm text-ember">Filtrar no Event Tracker →</Link>
          </div>
          <div>
            <h2 className="hud-label">Alertas</h2>
            <p className="mt-4 text-sm leading-relaxed text-fog">Receba avisos no seu servidor do Discord antes de cada evento, com canal, cargo e antecedência configuráveis.</p>
            <Link href="/dashboard/alerts" className="btn btn-ghost mt-5">Configurar alertas</Link>
          </div>
        </Container>
      </section>

      <section className="py-16 md:py-24">
        <Container className="grid gap-14 lg:grid-cols-3">
          <div>
            <h2 className="hud-label">Notícias e atualizações</h2>
            <ul className="mt-4 divide-y divide-tide/60">
              {news.slice(0, 4).map((n) => (
                <li key={n.slug} className="py-3">
                  <NewsAnchor item={n} className="text-mist hover:text-ember">{n.title}</NewsAnchor>
                  <p className="text-xs text-dim">{newsKindLabel[n.kind]} · {newsDate(n)}{n.language === "en" ? " · em inglês" : ""}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="hud-label">Guias em destaque</h2>
            <ul className="mt-4 divide-y divide-tide/60">
              {guides.map((g) => (
                <li key={g.slug} className="py-3">
                  <Link href={`/aion2/guides/${g.slug}`} className="text-mist hover:text-ember">{g.title}</Link>
                  <p className="text-xs text-dim">{g.category}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="hud-label">Ferramentas</h2>
            <ul className="mt-4 divide-y divide-tide/60">
              {tools.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <Link href={t.href ?? "/aion2/tools"} className="text-mist hover:text-ember">{t.name}</Link>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          </div>
        </Container>
        <Container className="mt-14">
          <DemoNotice>Este portal é um projeto da comunidade e não possui afiliação oficial com os detentores de AION. Informações de jogo sempre indicam a fonte.</DemoNotice>
        </Container>
      </section>
    </>
  );
}
