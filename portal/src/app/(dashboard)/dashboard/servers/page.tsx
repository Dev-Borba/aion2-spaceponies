import Link from "next/link";
import { DashboardHeading } from "@/components/dashboard/DashboardHeading";
import { GuildAvatar } from "@/components/dashboard/GuildPicker";
import { loadGuilds, type GuildSummary } from "@/lib/dashboard";
import { site } from "@/lib/site";

export const metadata = { title: "Meus servidores" };

function Lista({ guilds }: { guilds: GuildSummary[] }) {
  return (
    <ul className="divide-y divide-tide/60 rounded border border-tide/60">
      {guilds.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-4 p-4">
          <GuildAvatar g={g} />
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-2 font-medium text-mist">
              <span className="truncate">{g.name}</span>
              {g.botIn && <span className="shrink-0 rounded bg-lime/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-lime">MABEL está aqui</span>}
            </p>
            <p className="text-xs text-dim">{g.owner ? "Proprietário" : g.access === "role" ? "Acesso por cargo" : "Administrador"} · ID {g.id}</p>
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
    </ul>
  );
}

function Bloco({ id, titulo, descricao, guilds }: { id: string; titulo: string; descricao: string; guilds: GuildSummary[] }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        <h2 id={id} className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-fog">
          {titulo} <span className="rounded bg-tide px-1.5 py-0.5 text-[11px] text-mist">{guilds.length}</span>
        </h2>
        <p className="mt-1 text-xs text-dim">{descricao}</p>
      </div>
      <Lista guilds={guilds} />
    </section>
  );
}

export default async function ServersPage() {
  const { guilds, error } = await loadGuilds();
  // Sem como saber onde a MABEL está (sem token do bot): uma lista só.
  const separar = guilds.some((g) => g.botIn !== null);
  const com = guilds.filter((g) => g.botIn);
  const sem = guilds.filter((g) => !g.botIn);
  return (
    <>
      <DashboardHeading title="Meus servidores" description="Servidores onde você tem a permissão Gerenciar Servidor ou um cargo com acesso ao painel." />
      {error && <p role="alert" className="mb-6 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">{error}</p>}
      {guilds.length === 0 ? (
        !error && <p className="rounded border border-tide/60 p-6 text-sm text-fog">Nenhum servidor gerenciável encontrado.</p>
      ) : separar ? (
        <div className="space-y-10">
          {com.length > 0 && <Bloco id="com-mabel" titulo="Com a MABEL" descricao="A MABEL já está nesses servidores." guilds={com} />}
          {sem.length > 0 && <Bloco id="sem-mabel" titulo="Sem a MABEL" descricao="Servidores que você administra, mas onde a MABEL ainda não entrou." guilds={sem} />}
        </div>
      ) : (
        <Lista guilds={guilds} />
      )}
    </>
  );
}
