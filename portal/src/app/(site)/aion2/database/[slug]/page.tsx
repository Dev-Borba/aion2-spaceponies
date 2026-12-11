import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";
import { dbCategories, dbEntries } from "@/content/database";

export const generateStaticParams = () => dbEntries.map((e) => ({ slug: e.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const e = dbEntries.find((x) => x.slug === slug);
  return { title: e ? `${e.name} — Database` : "Database" };
}

export default async function EntryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = dbEntries.find((x) => x.slug === slug);
  if (!e) notFound();
  const category = dbCategories.find((c) => c.id === e.category)?.label ?? e.category;
  return (
    <>
      <PageHeader kicker={`Database · ${category}`} title={e.name} description={e.description} />
      <Aion2Nav />
      <Container className="grid gap-12 py-12 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-8">
          {e.demo && <DemoNotice>Entrada demonstrativa — não corresponde a um item real.</DemoNotice>}
          {e.attributes && (
            <section>
              <h2 className="hud-label mb-3">Atributos</h2>
              <dl className="divide-y divide-tide/60 border-y border-tide/60">
                {Object.entries(e.attributes).map(([k, v]) => (
                  <div key={k} className="flex justify-between py-3 text-sm">
                    <dt className="text-fog">{k}</dt>
                    <dd className="font-mono text-mist">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        <aside className="frame h-fit space-y-4 p-6 text-sm">
          <p><span className="hud-label block">Categoria</span> <span className="text-mist">{category}</span></p>
          <p><span className="hud-label block">Raridade</span> <span className="capitalize text-mist">{e.rarity ?? "—"}</span></p>
          <p><span className="hud-label block">Nível</span> <span className="text-mist">{e.level || "—"}</span></p>
          <p><span className="hud-label block">Tags</span> <span className="text-mist">{e.tags.join(", ")}</span></p>
          <p><span className="hud-label block">Fonte</span> {e.source?.url ? <a href={e.source.url} className="text-ember" target="_blank" rel="noopener noreferrer">{e.source.label}</a> : <span className="text-mist">{e.source?.label ?? "—"}</span>}</p>
        </aside>
      </Container>
      <Container className="pb-16">
        <Link href="/aion2/database" className="text-sm text-ember">← Voltar à database</Link>
      </Container>
    </>
  );
}
