import "server-only";
import { botGuildIds, guildIconUrl, manageableGuilds, type DiscordGuild } from "@/lib/auth/discord";
import { getSession } from "@/lib/auth/session";

/** `botIn`: a MABEL está no servidor (null quando não deu para saber). */
export type GuildSummary = { id: string; name: string; icon: string | null; owner: boolean; botIn: boolean | null };

export async function loadGuilds(): Promise<{ guilds: GuildSummary[]; error?: string }> {
  const session = await getSession();
  if (!session) return { guilds: [] };
  try {
    const [list, comBot] = await Promise.all([manageableGuilds(session.accessToken), botGuildIds().catch(() => null)]);
    const guilds = list.map((g: DiscordGuild) => ({ id: g.id, name: g.name, icon: guildIconUrl(g), owner: g.owner, botIn: comBot ? comBot.has(g.id) : null }));
    // Os servidores onde a MABEL já está vêm primeiro; o resto mantém a ordem do Discord.
    return { guilds: [...guilds.filter((g) => g.botIn), ...guilds.filter((g) => !g.botIn)] };
  } catch {
    return { guilds: [], error: "Não foi possível carregar seus servidores do Discord. Tente sair e entrar novamente." };
  }
}
