import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { GuildAvatar } from "@/components/dashboard/GuildPicker";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { discordModules } from "@/content/discord-modules";
import { loadGuilds } from "@/lib/dashboard";

export default async function GuildPage({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const { guilds } = await loadGuilds();
  const g = guilds.find((x) => x.id === guildId);
  if (!g) notFound();
  return (
    <>
      <DashboardHeading title={g.name} description={`ID ${g.id}`}>
        <GuildAvatar g={g} size={48} />
      </DashboardHeading>
      <ul className="divide-y divide-tide/60 rounded border border-tide/60">
        {discordModules.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-mist">{m.name}</p>
              <p className="text-sm text-fog">{m.description}</p>
            </div>
            <StatusBadge status={m.status} />
            {m.id === "aion-alerts" ? (
              <Link href={`/dashboard/alerts?guild=${g.id}`} className="btn btn-primary !min-h-9 !text-xs">Configurar</Link>
            ) : (
              <span className="btn btn-ghost !min-h-9 !text-xs" aria-disabled="true">Em breve</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
