import type { Metadata } from "next";
import { ExternalLink, Search } from "lucide-react";
import { Aion2Nav } from "@/components/aion2/Aion2Nav";
import { CharacterSearch } from "@/components/aion2/personagens/CharacterSearch";
import { Container, PageHeader } from "@/components/ui/Section";
import { BUSCA_OFICIAL, NOME_MAX, REGIOES } from "@/lib/aion2/character-search";
import { buscaLigada, lerFiltro, lerRegiao } from "@/lib/aion2/official";

export const metadata: Metadata = { title: "Personagens — AION 2", description: "Pesquise qualquer personagem de AION 2, Elyos ou Asmodiano, de todos os servidores: classe, nível e equipamentos." };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ nome?: string; regiao?: string; raca?: string; servidor?: string }> };

export default async function PersonagensPage({ searchParams }: Props) {
  const sp = await searchParams;
  const nome = typeof sp.nome === "string" ? sp.nome.slice(0, NOME_MAX) : "";
  const regiao = lerRegiao(typeof sp.regiao === "string" ? sp.regiao : null);
  const filtro = lerFiltro(typeof sp.raca === "string" ? sp.raca : null, typeof sp.servidor === "string" ? sp.servidor : null);
  return (
    <>
      <PageHeader kicker="AION 2" title="Personagens" description="Pesquise qualquer personagem do jogo, Elyos ou Asmodiano, de todos os servidores: classe, nível e equipamentos." />
      <Aion2Nav />
      <section className="py-12 md:py-16">
        <Container className="max-w-5xl space-y-6">
          {buscaLigada() ? (
            <CharacterSearch nomeInicial={nome} regiaoInicial={regiao} racaInicial={filtro.raca ? String(filtro.raca) : ""} servidorInicial={filtro.serverId ?? ""} />
          ) : (
            // Busca no site desligada (AION2_BUSCA_OFICIAL=off): o formulário só abre a busca oficial.
            <form action={BUSCA_OFICIAL} method="get" target="_blank" rel="noopener noreferrer" className="space-y-4 border border-tide/60 bg-night/40 p-5 md:p-7">
              <input type="hidden" name="race" value="all" />
              <input type="hidden" name="serverId" value="" />
              <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
                <label className="block">
                  <span className="text-sm font-medium text-mist">Nome do personagem</span>
                  <input name="keyword" required defaultValue={nome} maxLength={NOME_MAX} autoComplete="off" placeholder="Nome ou parte do nome" className="input mt-1.5" />
                </label>
                <label className="block">
                  <span className="text-sm font-medium text-mist">Região</span>
                  <select name="region" defaultValue={regiao} className="input mt-1.5">
                    {REGIOES.map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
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
          )}
          <p className="text-sm leading-relaxed text-fog">
            Os dados vêm da busca oficial do AION 2 e podem levar alguns minutos para atualizar aqui. No Discord, use <strong className="text-mist">/personagem</strong>.
          </p>
        </Container>
      </section>
    </>
  );
}
