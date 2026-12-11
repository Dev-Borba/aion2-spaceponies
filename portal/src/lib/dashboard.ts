import "server-only";
import { botGuildIds, fetchGuilds, guildIconUrl } from "@/lib/auth/discord";
import { accessibleGuilds, type AccessLevel } from "@/lib/auth/access";
import { getSession } from "@/lib/auth/session";

/** `botIn`: a MABEL está no servidor (null quando não deu para saber). */
/** `access`: "admin" (Gerenciar Servidor) ou "role" (cargo com acesso ao site). */
export type GuildSummary = { id: string; name: string; icon: string | null; owner: boolean; botIn: boolean | null; access: AccessLevel };

export async function loadGuilds(): Promise<{ guilds: GuildSummary[]; error?: string }> {
  const session = await getSession();
  if (!session) return { guilds: [] };
  try {
    const [todos, comBot] = await Promise.all([fetchGuilds(session.accessToken), botGuildIds().catch(() => null)]);
    const list = await accessibleGuilds(session.user.id, todos);
    const guilds = list.map((g) => ({ id: g.id, name: g.name, icon: guildIconUrl(g), owner: g.owner, botIn: comBot ? comBot.has(g.id) : null, access: g.access }));
    // Os servidores onde a MABEL já está vêm primeiro; o resto mantém a ordem do Discord.
    return { guilds: [...guilds.filter((g) => g.botIn), ...guilds.filter((g) => !g.botIn)] };
  } catch {
    return { guilds: [], error: "Não foi possível carregar seus servidores do Discord. Tente sair e entrar novamente." };
  }
}
