import "server-only";
import { guildIconUrl, manageableGuilds, type DiscordGuild } from "@/lib/auth/discord";
import { getSession } from "@/lib/auth/session";

export type GuildSummary = { id: string; name: string; icon: string | null; owner: boolean };

export async function loadGuilds(): Promise<{ guilds: GuildSummary[]; error?: string }> {
  const session = await getSession();
  if (!session) return { guilds: [] };
  try {
    const list = await manageableGuilds(session.accessToken);
    return { guilds: list.map((g: DiscordGuild) => ({ id: g.id, name: g.name, icon: guildIconUrl(g), owner: g.owner })) };
  } catch {
    return { guilds: [], error: "Não foi possível carregar seus servidores do Discord. Tente sair e entrar novamente." };
  }
}
