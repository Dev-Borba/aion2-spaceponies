import type { Metadata } from "next";
import Link from "next/link";
import { LegionBoard } from "@/components/aion2/LegionBoard";
import { Container, PageHeader } from "@/components/ui/Section";
import { charactersRepo } from "@/lib/data/characters";

export const metadata: Metadata = {
  title: "Ranking da legião",
  description: "Personagens de AION 2 da comunidade SpacePonies: composição de classes e ranking de combat power, cadastrados pelos próprios membros.",
};
export const dynamic = "force-dynamic";

export default async function LegionPage() {
  const characters = await charactersRepo().listPublic().catch(() => null);
  return (
    <>
      <PageHeader kicker="SpacePonies" title="Ranking da legião" description="Quem joga o quê, e quem está mais forte. Os dados são cadastrados pelos próprios membros pelo dashboard.">
        <Link href="/dashboard/personagens" className="btn btn-primary">Cadastrar meu personagem</Link>
      </PageHeader>
      <Container className="py-12 md:py-20">
        {characters ? (
          <LegionBoard characters={characters} />
        ) : (
          <p role="alert" className="rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">Não foi possível carregar o ranking agora. Tente novamente em instantes.</p>
        )}
        <p className="mt-12 max-w-2xl text-xs leading-relaxed text-dim">
          Cada membro informa e atualiza os próprios dados. Combat power e nível valem como informados — confira no jogo em caso de dúvida.
        </p>
      </Container>
    </>
  );
}
