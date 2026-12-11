import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { Container, PageHeader } from "@/components/ui/Section";
import { guides } from "@/content/guides";

export const generateStaticParams = () => guides.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = guides.find((x) => x.slug === slug);
  return { title: g?.title ?? "Guia", description: g?.summary };
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = guides.find((x) => x.slug === slug);
  if (!g) notFound();
  return (
    <>
      <PageHeader kicker={`Guia · ${g.category}`} title={g.title} description={g.summary} />
      <Aion2Nav />
      <Container className="max-w-3xl py-12 md:py-16">
        <article className="space-y-10">
          {g.sections.map((s) => (
            <section key={s.heading}>
              <h2 className="font-display text-2xl text-mist">{s.heading}</h2>
              <div className="prose-mabel mt-3">{s.body.map((p) => <p key={p}>{p}</p>)}</div>
            </section>
          ))}
        </article>
        <p className="mt-12 text-xs text-dim">Atualizado em {new Date(g.updatedAt + "T12:00:00").toLocaleDateString("pt-BR")}</p>
        <Link href="/aion2/guides" className="mt-4 inline-block text-sm text-ember">← Todos os guias</Link>
      </Container>
    </>
  );
}
