import type { Metadata } from "next";
import { ExternalLink, Search } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { Container, PageHeader } from "@/components/ui/Section";
import { BUSCA_OFICIAL, NOME_MAX, REGIOES } from "@/lib/aion2/character-search";

export const metadata: Metadata = { title: "Personagens — AION 2", description: "Pesquise qualquer personagem de AION 2 na busca oficial do jogo." };

export default function PersonagensPage() {
  return (
    <>
      <PageHeader kicker="AION 2" title="Personagens" description="Pesquise qualquer personagem do jogo: classe, nível, servidor e equipamentos." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-3xl space-y-6">
          {/* Formulário comum: o navegador de quem pesquisa abre a busca oficial; nada passa pela MABEL. */}
          <form action={BUSCA_OFICIAL} method="get" target="_blank" rel="noopener noreferrer" className="space-y-4 border border-tide/60 bg-night/40 p-5 md:p-7">
            <input type="hidden" name="race" value="all" />
            <input type="hidden" name="serverId" value="" />
            <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
              <label className="block">
                <span className="text-sm font-medium text-mist">Nome do personagem</span>
                <input name="keyword" required maxLength={NOME_MAX} autoComplete="off" placeholder="Nome ou parte do nome" className="input mt-1.5" />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-mist">Região</span>
                <select name="region" defaultValue="la" className="input mt-1.5">
                  {REGIOES.map(([v, nome]) => (
                    <option key={v} value={v}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="btn btn-primary min-h-11 px-6">
              <Search className="h-4 w-4" aria-hidden /> Pesquisar
              <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden />
            </button>
          </form>
          <p className="text-sm leading-relaxed text-fog">
            O resultado abre em outra aba, na busca oficial do AION 2. Ela mostra todos os personagens da região com classe, nível e servidor; clicando no personagem aparecem os equipamentos, as habilidades e os stigmas. No Discord, use <strong className="text-mist">/personagem</strong>.
          </p>
        </Container>
      </section>
    </>
  );
}
