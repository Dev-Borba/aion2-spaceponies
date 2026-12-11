import Link from "next/link";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { GuildAvatar } from "@/components/dashboard/GuildPicker";
import { loadGuilds } from "@/lib/dashboard";
import { site } from "@/lib/site";

export const metadata = { title: "Meus servidores" };

export default async function ServersPage() {
  const { guilds, error } = await loadGuilds();
  return (
    <>
      <DashboardHeading title="Meus servidores" description="Servidores onde você tem a permissão Gerenciar Servidor." />
      {error && <p role="alert" className="mb-6 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>}
      <ul className="divide-y divide-tide/60 rounded border border-tide/60">
        {guilds.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-4 p-4">
            <GuildAvatar g={g} />
            <div className="min-w-0 flex-1">
              <p className="flex min-w-0 items-center gap-2 font-medium text-mist">
                <span className="truncate">{g.name}</span>
                {g.botIn && <span className="shrink-0 rounded bg-lime/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-lime">MABEL está aqui</span>}
              </p>
              <p className="text-xs text-dim">{g.owner ? "Proprietário" : "Administrador"} · ID {g.id}</p>
            </div>
            <div className="flex gap-2">
              {site.inviteUrl && g.botIn === false && (
                <a href={`${site.inviteUrl}${site.inviteUrl.includes("?") ? "&" : "?"}guild_id=${g.id}&disable_guild_select=true`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost !min-h-9 !text-xs">
                  Adicionar MABEL
                </a>
              )}
              <Link href={`/dashboard/servers/${g.id}`} className="btn btn-primary !min-h-9 !text-xs">Configurar</Link>
            </div>
          </li>
        ))}
        {guilds.length === 0 && !error && <li className="p-6 text-sm text-fog">Nenhum servidor gerenciável encontrado.</li>}
      </ul>
    </>
  );
}
