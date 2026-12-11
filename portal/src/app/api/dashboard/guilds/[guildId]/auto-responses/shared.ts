import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { guildResources } from "@/lib/auth/discord";
import { env } from "@/lib/env";

/** O bot atende um único servidor (DISCORD_GUILD_ID no bot = SPACEPONIES_GUILD_ID no portal). */
export function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só responde no servidor da SpacePonies.");
}

/** Canais lidos com o token do bot (só no servidor). Sem token: null (desenvolvimento). */
export async function canais(guildId: string) {
  if (!env.DISCORD_BOT_TOKEN) return null;
  const res = await guildResources(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais deste servidor. Confira se a MABEL está nele.");
  });
  return res.channels.map(({ id, name }) => ({ id, name }));
}

export async function assertCanal(guildId: string, channelId: string | null) {
  if (channelId === null) return;
  const lista = await canais(guildId);
  if (lista && !lista.some((c) => c.id === channelId)) throw new HttpError(422, "Escolha um canal deste servidor.");
}
