import type { Metadata } from "next";
import Link from "next/link";
import { CommandsExplorer } from "@/components/discord/CommandsExplorer";
import { Container, PageHeader } from "@/components/ui/Section";
import { commands } from "@/content/commands";

export const metadata: Metadata = { title: "Comandos", description: "Documentação pesquisável dos comandos da MABEL, com exemplos de uso." };

export default function CommandsPage() {
  return (
    <>
      <PageHeader kicker="Documentação" title="Comandos da MABEL" description="Pesquise por nome, módulo ou descrição. Copie exemplos com um clique." />
      <Container className="space-y-8 py-12 md:py-16">
        <p className="max-w-3xl text-sm text-fog">
          Estes são os comandos registrados na MABEL. Os marcados <strong className="text-mist">(SpacePonies)</strong> só existem no servidor da legião. Quase tudo também pode ser configurado pelo <Link href="/dashboard" className="text-antenna underline-offset-4 hover:underline">dashboard</Link>, sem digitar comandos.
        </p>
        <CommandsExplorer commands={commands} />
      </Container>
    </>
  );
}
