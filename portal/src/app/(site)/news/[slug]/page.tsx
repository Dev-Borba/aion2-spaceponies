import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";
import { news, newsKindLabel } from "@/content/news";

export const generateStaticParams = () => news.map((n) => ({ slug: n.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const n = news.find((x) => x.slug === slug);
  return n ? { title: n.title, description: n.summary, openGraph: { type: "article", publishedTime: n.publishedAt } } : { title: "Notícia" };
}

export default async function NewsArticle({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const n = news.find((x) => x.slug === slug);
  if (!n) notFound();
  return (
    <>
      <PageHeader kicker={newsKindLabel[n.kind]} title={n.title} description={n.summary} />
      <Container className="max-w-3xl py-12 md:py-16">
        {n.demo && <DemoNotice className="mb-8">Exemplo de layout — não é uma notícia real.</DemoNotice>}
        <p className="font-mono text-xs text-dim">
          Publicado em <time dateTime={n.publishedAt}>{new Date(n.publishedAt + "T12:00:00").toLocaleDateString("pt-BR", { dateStyle: "long" })}</time> · Fonte:{" "}
          {n.source.url ? <a href={n.source.url} target="_blank" rel="noopener noreferrer" className="text-ember underline">{n.source.label}</a> : n.source.label}
        </p>
        <article className="prose-mabel mt-8">{n.body.map((p) => <p key={p}>{p}</p>)}</article>
        <Link href="/news" className="mt-12 inline-block text-sm text-ember">← Todas as notícias</Link>
      </Container>
    </>
  );
}
