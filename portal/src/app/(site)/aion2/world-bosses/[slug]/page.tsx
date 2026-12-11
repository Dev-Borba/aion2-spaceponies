import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { WorldBossTracker } from "@/components/aion2/WorldBossTracker";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";
import { ScheduleSourceNote } from "@/components/aion2/EventTracker";
import { getEvents } from "@/lib/data/events";
import { worldBosses } from "@/content/bosses";

export const generateStaticParams = () => worldBosses.map((b) => ({ slug: b.slug }));
export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const b = worldBosses.find((x) => x.slug === slug);
  return { title: b ? `${b.name} — World Boss` : "World Boss" };
}

export default async function BossPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const boss = worldBosses.find((b) => b.slug === slug);
  if (!boss) notFound();
  const { events, source } = await getEvents();
  return (
    <>
      <PageHeader kicker="Boss de campo" title={boss.name} description={boss.info ?? ""} />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-8">
            {boss.demo && <DemoNotice>Ficha demonstrativa — não corresponde a um boss real.</DemoNotice>}
            <WorldBossTracker bosses={[boss]} events={events} demo={boss.demo} />
            <ScheduleSourceNote source={source} />
          </div>
          <aside className="space-y-8">
            <div>
              <h2 className="hud-label">Recompensas</h2>
              {boss.rewards.length ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-fog marker:text-gold">
                  {boss.rewards.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-dim">Ainda não catalogadas. Vamos preencher quando houver uma fonte confiável.</p>
              )}
            </div>
            <div>
              <h2 className="hud-label">Local</h2>
              <p className="mt-3 text-sm text-dim">{boss.location ?? "Ainda não catalogado."}</p>
            </div>
            <Link href="/aion2/world-bosses" className="text-sm text-ember">← Todos os World Bosses</Link>
          </aside>
        </Container>
      </section>
    </>
  );
}
