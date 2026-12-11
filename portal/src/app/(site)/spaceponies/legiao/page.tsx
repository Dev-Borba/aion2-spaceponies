import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { LegionBoard } from "@/components/aion2/LegionBoard";
import { Container, PageHeader } from "@/components/ui/Section";
import { charactersRepo } from "@/lib/data/characters";
import { atualizarAtrasados } from "@/lib/data/legion-refresh";

export const metadata: Metadata = {
  title: "Ranking da legião",
  description: "Personagens de AION 2 da comunidade SpacePonies: composição de classes e ranking de combat power e nível de item, conferidos no jogo.",
};
export const dynamic = "force-dynamic";

export default async function LegionPage() {
  const characters = await charactersRepo().listPublic().catch(() => null);
  // Depois de responder, confere no jogo alguns personagens atrasados (no máximo uma rodada por minuto).
  after(atualizarAtrasados);
  return (
    <>
      <PageHeader kicker="SpacePonies" title="Ranking da legião" description="Quem joga o quê, e quem está mais forte. Cada membro cadastra o próprio personagem e a MABEL confere no jogo: classe, nível, combat power e nível de item se atualizam sozinhos.">
        <Link href="/dashboard/personagens" className="btn btn-primary">Cadastrar meu personagem</Link>
      </PageHeader>
      <Container className="py-12 md:py-20">
        {characters ? (
          <LegionBoard characters={characters} />
        ) : (
          <p role="alert" className="rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">Não foi possível carregar o ranking agora. Tente novamente em instantes.</p>
        )}
        <p className="mt-12 max-w-2xl text-xs leading-relaxed text-dim">
          Personagens com o selo de conferido tiveram os dados lidos da ficha oficial do jogo nas últimas horas. Os que a MABEL não achou com o nome e servidor
          cadastrados aparecem com os valores informados pelo próprio membro.
        </p>
      </Container>
    </>
  );
}
