import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CinematicIntro } from "@/components/cinematic/CinematicIntro";
import { EventTracker } from "@/components/aion2/EventTracker";
import { AddMabelButton } from "@/components/layout/Navbar";
import { Container, SectionHeading } from "@/components/ui/Section";
import { Parallax, Reveal } from "@/components/ui/Reveal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getEvents } from "@/lib/data/events";
import { newsKindLabel } from "@/content/news";
import { getAllNews } from "@/lib/data/official-news";
import { NewsAnchor, newsDate } from "@/components/ui/NewsAnchor";
import type { Availability } from "@/lib/types";
import { site } from "@/lib/site";

export const revalidate = 60;

const portalIndex: { href: string; title: string; desc: string; status: Availability }[] = [
  { href: "/mabel", title: "MABEL", desc: "História, funcionalidades, status e changelog", status: "available" },
  { href: "/aion2/events", title: "Event Tracker", desc: "Eventos ativos, próximos e contagens regressivas", status: "beta" },
  { href: "/aion2/world-bosses", title: "World Bosses", desc: "Surgimentos, locais, recompensas e avisos", status: "awaiting-data" },
  { href: "/aion2", title: "Hub AION 2", desc: "Classes, database, mapa e guias", status: "awaiting-data" },
  { href: "/aion2/tools", title: "Ferramentas", desc: "Planejadores e calculadoras para jogadores", status: "planned" },
  { href: "/discord", title: "Discord", desc: "Módulos de comunidade e documentação de comandos", status: "available" },
  { href: "/dashboard", title: "Dashboard", desc: "Configure a MABEL no seu servidor", status: "beta" },
];

const highlights = [
  { href: "/aion2/classes", label: "Classes", text: "Funções, builds e guias PvE/PvP por classe." },
  { href: "/aion2/database", label: "Database", text: "Equipamentos, materiais, NPCs, monstros, missões e crafting." },
  { href: "/aion2/map", label: "Mapa", text: "O mapa do jogo marcado pela comunidade: bosses, NPCs, recursos e mais." },
  { href: "/aion2/guides", label: "Guias", text: "Conteúdo da comunidade e tutoriais do portal." },
];

export default async function HomePage() {
  const { events, source } = await getEvents();
  const latest = (await getAllNews()).items.slice(0, 3);

  return (
    <>
      <CinematicIntro />

      {/* ───────── Etapa 06 — Portal ───────── */}
      <section id="portal" className="relative scroll-mt-[var(--nav-h)] bg-abyss pt-24 pb-20 md:pt-32">
        <Container>
          <SectionHeading index="06" kicker="Portal" title="Tudo o que a comunidade precisa, em um só lugar." description="A partir daqui, o portal prioriza velocidade e clareza: ferramentas, dados e configurações a um clique." />
          <ul className="mt-14 border-t border-tide/60">
            {portalIndex.map((item, i) => (
              <li key={item.href} className="border-b border-tide/60">
                <Link href={item.href} className="group grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 py-5 transition-colors hover:bg-night/50 md:grid-cols-[4rem_1fr_1.2fr_auto] md:py-7">
                  <span className="font-mono text-xs text-dim">{String(i + 1).padStart(2, "0")}</span>
                  <span className="font-display text-2xl tracking-wide text-mist transition-colors group-hover:text-ember md:text-4xl">{item.title}</span>
                  <span className="hidden text-sm text-fog md:block">{item.desc}</span>
                  <span className="flex items-center gap-3">
                    <span className="hidden sm:block"><StatusBadge status={item.status} /></span>
                    <ArrowUpRight className="h-5 w-5 text-dim transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-antenna" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* ───────── Próximos eventos + destaques ───────── */}
      <section className="relative overflow-hidden bg-abyss py-20 md:py-28">
        <Container className="grid gap-16 lg:grid-cols-[1.1fr_0.9fr]">
          <Reveal>
            <SectionHeading kicker="Próximos eventos" title="O relógio do jogo nunca para." description="Próximos bosses, fendas, cercos e resets no seu fuso horário." />
            <div className="mt-10">
              <EventTracker events={events} source={source} compact />
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <SectionHeading kicker="Destaques do jogo" title="Conhecimento de AION 2" description="Áreas estruturadas e prontas para receber dados oficiais e conteúdo curado pela comunidade." />
            <dl className="mt-10 divide-y divide-tide/60 border-y border-tide/60">
              {highlights.map((h) => (
                <div key={h.href} className="py-5">
                  <dt>
                    <Link href={h.href} className="font-display text-xl text-mist hover:text-ember">
                      {h.label}
                    </Link>
                  </dt>
                  <dd className="mt-1 text-sm text-fog">{h.text}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </Container>
      </section>

      {/* ───────── Notícias ───────── */}
      <section className="bg-abyss py-20 md:py-28">
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHeading kicker="Últimas notícias" title="Do portal e do jogo" />
            <Link href="/news" className="btn btn-ghost">
              Todas as notícias
            </Link>
          </div>
          <ol className="mt-12 grid gap-px bg-tide/50 md:grid-cols-3">
            {latest.map((n) => (
              <li key={n.slug} className="bg-abyss">
                <NewsAnchor item={n} className="group flex h-full flex-col p-6 transition-colors hover:bg-night md:p-8">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hud-label">{newsKindLabel[n.kind]}</span>
                    {n.demo && <StatusBadge status="demo" />}
                  </div>
                  <h3 className="mt-4 font-display text-xl leading-snug text-mist group-hover:text-ember">{n.title}</h3>
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-fog">{n.summary}</p>
                  <p className="mt-6 font-mono text-[11px] text-dim">
                    <time dateTime={n.publishedAt}>{newsDate(n)}</time> · {n.source.label}
                    {n.language === "en" ? " · em inglês" : ""}
                  </p>
                </NewsAnchor>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* ───────── SpacePonies ───────── */}
      <section className="relative overflow-hidden bg-night py-24 md:py-32">
        <Parallax className="pointer-events-none absolute inset-0" speed={8}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/images/aion-bg.webp" alt="" loading="lazy" className="h-[120%] w-full object-cover opacity-50" />
        </Parallax>
        <div className="absolute inset-0 bg-gradient-to-r from-abyss via-abyss/80 to-abyss/30" />
        <Container className="relative grid items-center gap-12 md:grid-cols-[1.2fr_0.8fr]">
          <Reveal>
            <SectionHeading
              kicker="Comunidade"
              title={
                <>
                  Nascida na <span className="text-lime">SpacePonies</span>.
                </>
              }
              description="A MABEL foi criada para a comunidade SpacePonies — e carrega a identidade da legião em cada alerta, cada evento e cada novo membro recebido no Discord."
            />
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/spaceponies" className="btn btn-primary">
                Conhecer a SpacePonies
              </Link>
              {site.communityDiscordUrl && (
                <a href={site.communityDiscordUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                  Discord oficial
                </a>
              )}
            </div>
          </Reveal>
          <picture className="mx-auto block w-56 md:w-72">
            <source srcSet="/media/images/mabel-600.webp" type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/images/mabel.png" alt="MABEL acenando" width={904} height={1215} loading="lazy" className="h-auto w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.5)]" />
          </picture>
        </Container>
      </section>

      {/* ───────── Convite ───────── */}
      <section className="relative overflow-hidden bg-abyss py-24 text-center md:py-36">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(168,221,92,0.12),transparent_65%)]" />
        <Container className="relative">
          <p className="hud-label">Convite</p>
          <h2 className="mx-auto mt-5 max-w-3xl font-display text-[clamp(2.25rem,5.5vw,4.75rem)] leading-[1.04] text-mist">
            Leve a MABEL para o <span className="text-gilded">seu servidor</span>.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-fog">Alertas de AION 2 no canal certo, para o cargo certo, na hora certa.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <AddMabelButton />
            <Link href="/dashboard" className="btn btn-ghost">
              Acessar Dashboard
            </Link>
          </div>
        </Container>
      </section>
    </>
  );
}
