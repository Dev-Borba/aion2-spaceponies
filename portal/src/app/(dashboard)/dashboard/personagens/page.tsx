import Link from "next/link";
import { CharactersManager } from "@/components/dashboard/CharactersManager";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";

export const metadata = { title: "Meus personagens" };

export default function MyCharactersPage() {
  return (
    <>
      <DashboardHeading title="Meus personagens" description="Cadastre seus personagens de AION 2 para aparecer no ranking da legião e acompanhar sua evolução de combat power.">
        <Link href="/spaceponies/legiao" className="btn btn-ghost">Ver ranking da legião</Link>
      </DashboardHeading>
      <CharactersManager />
      <p className="mt-10 max-w-2xl text-xs leading-relaxed text-dim">
        Os dados são informados por você. No ranking público aparecem só nome do personagem, classe, facção, servidor, nível e combat power — nunca seu usuário do Discord. Desmarque “Mostrar no ranking” para manter um personagem privado.
      </p>
    </>
  );
}
