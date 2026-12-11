import type { Metadata } from "next";
import { Container, PageHeader } from "@/components/ui/Section";
import { NewsList } from "@/components/ui/NewsList";
import { getAllNews, officialNewsSource } from "@/lib/data/official-news";

export const metadata: Metadata = { title: "Notícias", description: "Anúncios, atualizações, patch notes e manutenções de AION 2, direto do site oficial, e as novidades do portal da MABEL." };
export const revalidate = 1800;

export default async function NewsPage() {
  const { items, official } = await getAllNews();
  const fetched = new Date(official.fetchedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  return (
    <>
      <PageHeader kicker="Portal" title="Notícias e atualizações" description="Anúncios e patch notes do site oficial de AION 2, mais as novidades do portal. Cada item leva à fonte original." />
      <Container className="space-y-8 py-12 md:py-16">
        <p className="max-w-3xl border-l-2 border-gold/60 pl-4 text-sm leading-relaxed text-dim">
          {official.items.length > 0 ? (
            <>
              As notícias do jogo vêm do{" "}
              <a href={officialNewsSource.url} target="_blank" rel="noopener noreferrer" className="text-fog underline decoration-tide underline-offset-2 hover:text-ember">
                site oficial de AION 2
              </a>{" "}
              (servidor Global, em inglês). Mostramos título, data e o resumo da própria NC; o texto completo abre no site oficial. Atualizado em {fetched}.
            </>
          ) : (
            <>
              Não foi possível carregar as notícias do{" "}
              <a href={officialNewsSource.url} target="_blank" rel="noopener noreferrer" className="text-fog underline decoration-tide underline-offset-2 hover:text-ember">
                site oficial
              </a>{" "}
              agora. Tentaremos de novo em alguns minutos.
            </>
          )}
        </p>
        <NewsList items={items} />
      </Container>
    </>
  );
}
