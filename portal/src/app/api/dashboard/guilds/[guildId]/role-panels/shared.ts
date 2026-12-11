import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { botTopRolePosition, guildEmojis, guildResources } from "@/lib/auth/discord";
import { env } from "@/lib/env";
import type { PanelInput } from "@/lib/data/role-panels";
import type { TicketPanelInput } from "@/lib/data/ticket-panels";
import type { AnnouncementInput } from "@/lib/data/announcements";

export function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só publica painéis no servidor da SpacePonies.");
}

export const idValido = (id: string, msg = "Painel inválido.") => {
  if (!/^[1-9]\d{0,17}$/.test(id)) throw new HttpError(400, msg);
  return id;
};

/** Canais, cargos (com quais a MABEL consegue dar) e emojis, lidos com o token do bot. Sem token: null. */
export async function recursos(guildId: string) {
  if (!env.DISCORD_BOT_TOKEN) return null;
  const [res, topo, emojis] = await Promise.all([guildResources(guildId), botTopRolePosition(guildId).catch(() => null), guildEmojis(guildId).catch(() => [])]);
  return {
    channels: res.channels.map(({ id, name }) => ({ id, name })),
    categories: res.categories.map(({ id, name }) => ({ id, name })),
    voices: res.voices.map(({ id, name, parent_id }) => ({ id, name, parentId: parent_id })),
    roles: res.roles.map(({ id, name, color, position }) => ({ id, name, color, assignable: topo === null ? true : position < topo })),
    emojis,
  };
}

/** Confere canal e cargos contra o servidor real. */
export async function conferirNoServidor(guildId: string, p: PanelInput) {
  const r = await recursos(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais e cargos do servidor. Confira se a MABEL está nele.");
  });
  if (!r) return null;
  if (p.publishChannelId && !r.channels.some((c) => c.id === p.publishChannelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
  for (const [i, o] of p.options.entries()) {
    const role = r.roles.find((x) => x.id === o.roleId);
    if (!role) throw new HttpError(422, `Botão ${i + 1}: escolha um cargo deste servidor.`);
    if (!role.assignable) throw new HttpError(422, `Botão ${i + 1}: a MABEL não consegue dar o cargo “${role.name}”, porque ele está acima do cargo dela. Suba o cargo da MABEL nas configurações do servidor.`);
  }
  return r.emojis.map((e) => e.id);
}

const lerRecursos = (guildId: string) =>
  recursos(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais e cargos do servidor. Confira se a MABEL está nele.");
  });

/** Confere canal, categoria e cargo da equipe de um painel de tickets contra o servidor real. */
export async function conferirTicketNoServidor(guildId: string, p: TicketPanelInput) {
  const r = await lerRecursos(guildId);
  if (!r) return null;
  if (p.publishChannelId && !r.channels.some((c) => c.id === p.publishChannelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
  if (p.ticketCategoryId && !r.categories.some((c) => c.id === p.ticketCategoryId)) throw new HttpError(422, "Escolha uma categoria deste servidor.");
  if (p.staffRoleId && !r.roles.some((x) => x.id === p.staffRoleId)) throw new HttpError(422, "Escolha um cargo deste servidor para a equipe.");
  return r.emojis.map((e) => e.id);
}

/** Confere canal e cargo mencionado de um anúncio contra o servidor real (o ID do servidor = @everyone). */
export async function conferirAnuncioNoServidor(guildId: string, a: AnnouncementInput) {
  const r = await lerRecursos(guildId);
  if (!r) return;
  if (a.publishChannelId && !r.channels.some((c) => c.id === a.publishChannelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
  if (a.mentionRoleId && a.mentionRoleId !== guildId && !r.roles.some((x) => x.id === a.mentionRoleId)) throw new HttpError(422, "Escolha um cargo deste servidor para mencionar.");
}
