import type { Metadata } from "next";
import { CommandsExplorer } from "@/components/discord/CommandsExplorer";
import { Container, PageHeader } from "@/components/ui/Section";
import { DemoNotice } from "@/components/ui/StatusBadge";
import { commands } from "@/content/commands";

export const metadata: Metadata = { title: "Comandos", description: "Documentação pesquisável dos comandos da MABEL, com exemplos de uso." };

export default function CommandsPage() {
  return (
    <>
      <PageHeader kicker="Documentação" title="Comandos da MABEL" description="Pesquise por nome, módulo ou descrição. Copie exemplos com um clique." />
      <Container className="space-y-8 py-12 md:py-16">
        <DemoNotice>
          Esta é uma <strong>lista proposta</strong>: nenhum comando está marcado como disponível até a confirmação com os comandos realmente registrados no bot.
        </DemoNotice>
        <CommandsExplorer commands={commands} />
      </Container>
    </>
  );
}
