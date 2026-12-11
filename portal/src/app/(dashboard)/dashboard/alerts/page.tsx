import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { GuildPicker } from "@/components/dashboard/GuildPicker";
import { AlertSettingsForm } from "@/components/dashboard/AlertSettingsForm";
import { loadGuilds } from "@/lib/dashboard";
import { env } from "@/lib/env";

export const metadata = { title: "Alertas de AION 2" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ guild?: string }> }) {
  const { guild } = await searchParams;
  const { guilds, error } = await loadGuilds();
  // O bot atende só o servidor da SpacePonies; sem o ID configurado (desenvolvimento), permite escolher.
  const fixed = env.SPACEPONIES_GUILD_ID;
  const selected = fixed ? guilds.find((g) => g.id === fixed) : (guilds.find((g) => g.id === guild) ?? (guilds.length === 1 ? guilds[0] : undefined));
  return (
    <>
      <DashboardHeading title="Alertas de AION 2" description="Os mesmos alertas do comando /alertas da MABEL: por evento, escolha o canal, o cargo mencionado e a antecedência. Em “Mensagem”, personalize o texto de cada alerta. O bot passa a usar na hora." />
      {error && <p role="alert" className="mb-6 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>}
      {!fixed && (
        <div className="mb-8">
          <p className="mb-2 text-sm text-fog">Servidor</p>
          <GuildPicker guilds={guilds} selected={selected?.id} basePath="/dashboard/alerts" />
        </div>
      )}
      {selected ? (
        <AlertSettingsForm key={selected.id} guildId={selected.id} />
      ) : fixed ? (
        <p className="rounded border border-tide/60 px-4 py-3 text-sm text-fog">Você precisa da permissão <strong className="text-mist">Gerenciar Servidor</strong> ou de um cargo com acesso ao painel no Discord da SpacePonies para configurar os alertas.</p>
      ) : (
        guilds.length > 0 && <p className="text-sm text-dim">Selecione um servidor para configurar.</p>
      )}
    </>
  );
}
