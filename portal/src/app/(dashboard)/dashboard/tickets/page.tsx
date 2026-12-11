import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { GuildPicker } from "@/components/dashboard/GuildPicker";
import { TicketPanelsManager } from "@/components/dashboard/RolePanelsManager";
import { TicketsList } from "@/components/dashboard/TicketsList";
import { loadGuilds } from "@/lib/dashboard";
import { env } from "@/lib/env";

export const metadata = { title: "Tickets" };

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ guild?: string }> }) {
  const { guild } = await searchParams;
  const { guilds, error } = await loadGuilds();
  // O bot atende só o servidor da SpacePonies; sem o ID configurado (desenvolvimento), permite escolher.
  const fixed = env.SPACEPONIES_GUILD_ID;
  const selected = fixed ? guilds.find((g) => g.id === fixed) : (guilds.find((g) => g.id === guild) ?? (guilds.length === 1 ? guilds[0] : undefined));
  return (
    <>
      <DashboardHeading title="Tickets" description="Atendimento em canais privados: a pessoa clica no botão do painel e a MABEL abre um canal privado só com ela e a equipe." />
      {error && <p role="alert" className="mb-6 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>}
      {!fixed && (
        <div className="mb-8">
          <p className="mb-2 text-sm text-fog">Servidor</p>
          <GuildPicker guilds={guilds} selected={selected?.id} basePath="/dashboard/tickets" />
        </div>
      )}
      {selected ? (
        <div key={selected.id} className="space-y-14">
          <TicketsList guildId={selected.id} />
          <section aria-labelledby="paineis-titulo" className="space-y-4">
            <h2 id="paineis-titulo" className="text-lg font-semibold text-mist">
              Painéis de atendimento
            </h2>
            <TicketPanelsManager guildId={selected.id} />
          </section>
        </div>
      ) : fixed ? (
        <p className="rounded border border-tide/60 px-4 py-3 text-sm text-fog">
          Você precisa da permissão <strong className="text-mist">Gerenciar Servidor</strong> ou de um cargo com acesso ao painel no Discord da SpacePonies para cuidar dos tickets.
        </p>
      ) : (
        guilds.length > 0 && <p className="text-sm text-dim">Selecione um servidor.</p>
      )}
    </>
  );
}
