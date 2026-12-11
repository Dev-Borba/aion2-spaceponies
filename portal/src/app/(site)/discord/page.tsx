import type { Metadata } from "next";
import Link from "next/link";
import { AddMabelButton } from "@/components/layout/Navbar";
import { Container, PageHeader, SectionHeading } from "@/components/ui/Section";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { discordModules } from "@/content/discord-modules";

export const metadata: Metadata = { title: "Discord", description: "Módulos da MABEL para gerenciamento de comunidades no Discord: moderação, tickets, autorole, logs, alertas de AION 2 e mais." };

export default function DiscordPage() {
  const available = discordModules.filter((m) => m.status === "available" || m.status === "beta");
  const planned = discordModules.filter((m) => m.status === "planned");
  return (
    <>
      <PageHeader kicker="Comunidades" title="A MABEL no seu Discord" description="Módulos para organizar, proteger e animar comunidades de MMORPG.">
        <div className="flex flex-wrap gap-3">
          <AddMabelButton />
          <Link href="/commands" className="btn btn-ghost">Ver comandos</Link>
          <Link href="/dashboard" className="btn btn-ghost">Dashboard</Link>
        </div>
      </PageHeader>
      <Container className="grid gap-16 py-16 md:py-24 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <SectionHeading kicker="Disponível" title="Em produção" />
          <ul className="mt-8 space-y-6">
            {available.map((m) => (
              <li key={m.id} className="border-l-2 border-lime pl-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-display text-xl text-mist">{m.name}</h3>
                  <StatusBadge status={m.status} />
                </div>
                <p className="mt-2 text-sm text-fog">{m.description}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <SectionHeading kicker="Roteiro" title="Planejados" />
          <ul className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {planned.map((m) => (
              <li key={m.id} className="border-l border-tide pl-5">
                <h3 className="text-mist">{m.name}</h3>
                <p className="mt-1 text-sm text-fog">{m.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </>
  );
}
