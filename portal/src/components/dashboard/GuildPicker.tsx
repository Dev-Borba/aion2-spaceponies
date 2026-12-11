import Image from "next/image";
import Link from "next/link";
import type { GuildSummary } from "@/lib/dashboard";
import { cn } from "@/lib/cn";

export function GuildAvatar({ g, size = 40 }: { g: GuildSummary; size?: number }) {
  return g.icon ? (
    <Image src={g.icon} alt="" width={size} height={size} className="rounded-xl" />
  ) : (
    <span className="flex items-center justify-center rounded-xl bg-tide text-sm font-semibold text-mist" style={{ width: size, height: size }} aria-hidden>
      {g.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
    </span>
  );
}

export function GuildPicker({ guilds, selected, basePath }: { guilds: GuildSummary[]; selected?: string; basePath: string }) {
  if (guilds.length === 0) return <p className="text-sm text-fog">Você não tem acesso a nenhum servidor (permissão “Gerenciar Servidor” ou um cargo com acesso ao painel).</p>;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Selecionar servidor">
      {guilds.map((g) => (
        <li key={g.id}>
          <Link href={`${basePath}?guild=${g.id}`} aria-current={selected === g.id ? "true" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded border px-2 pr-3 text-sm", selected === g.id ? "border-lime/60 bg-night text-mist" : "border-tide/60 text-fog hover:text-mist")}>
            <GuildAvatar g={g} size={28} />
            <span className="max-w-40 truncate">{g.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
