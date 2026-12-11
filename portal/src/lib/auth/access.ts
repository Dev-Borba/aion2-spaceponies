import "server-only";
import { env } from "@/lib/env";
import { db, dbConfigured } from "@/lib/db";
import { canManage, type DiscordGuild } from "./discord";

/**
 * Quem pode configurar a MABEL num servidor:
 *   - "admin": tem Gerenciar Servidor (ou Administrador, ou é dono) — sempre pode, e só ele muda a lista de cargos;
 *   - "role":  tem um dos cargos escolhidos em dashboard_access_roles (tabela criada pelo bot).
 * Os cargos da pessoa vêm do Discord pelo token do bot, nunca do navegador.
 */
export type AccessLevel = "admin" | "role";

const API = "https://discord.com/api/v10";
const g = globalThis as unknown as { __mabelAcesso?: Map<string, string[]> };
export const memAcesso = () => (g.__mabelAcesso ??= new Map());

/* ───────── Cargos com acesso (cache curto) ───────── */

const cacheCargos = new Map<string, { at: number; ids: string[] }>();

export function clearAccessCache(guildId?: string) {
  if (guildId) cacheCargos.delete(guildId);
  else cacheCargos.clear();
  cacheGuilds = null;
}

export async function accessRoleIds(guildId: string): Promise<string[]> {
  if (!dbConfigured()) return memAcesso().get(guildId) ?? [];
  const c = cacheCargos.get(guildId);
  if (c && Date.now() - c.at < 30_000) return c.ids;
  try {
    const { rows } = await db().query("select role_id from dashboard_access_roles where guild_id = $1 order by role_id", [guildId]);
    const ids = rows.map((r: { role_id: string }) => r.role_id);
    cacheCargos.set(guildId, { at: Date.now(), ids });
    return ids;
  } catch (e) {
    // Tabela ainda não criada pelo bot: ninguém além da administração.
    if ((e as { code?: string }).code === "42P01") return [];
    throw e;
  }
}

let cacheGuilds: { at: number; ids: Set<string> } | null = null;

/** Servidores que têm algum cargo com acesso (para montar a lista de servidores). */
async function guildsWithAccessRoles(): Promise<Set<string>> {
  if (!dbConfigured()) return new Set([...memAcesso()].filter(([, v]) => v.length).map(([k]) => k));
  if (cacheGuilds && Date.now() - cacheGuilds.at < 30_000) return cacheGuilds.ids;
  try {
    const { rows } = await db().query("select distinct guild_id from dashboard_access_roles");
    cacheGuilds = { at: Date.now(), ids: new Set(rows.map((r: { guild_id: string }) => r.guild_id)) };
    return cacheGuilds.ids;
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return new Set();
    throw e;
  }
}

/* ───────── Cargos do membro (cache de 1 minuto) ───────── */

const cacheMembro = new Map<string, { at: number; roles: string[] | null }>();

/** Cargos do membro no servidor, lidos pelo bot. null = não é membro (ou o bot não está lá). */
export async function memberRoleIds(guildId: string, userId: string): Promise<string[] | null> {
  const chave = `${guildId}:${userId}`;
  const c = cacheMembro.get(chave);
  if (c && Date.now() - c.at < 60_000) return c.roles;
  if (!env.DISCORD_BOT_TOKEN) return null;
  const res = await fetch(`${API}/guilds/${guildId}/members/${userId}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, cache: "no-store" });
  if (res.status === 404 || res.status === 403) {
    cacheMembro.set(chave, { at: Date.now(), roles: null });
    return null;
  }
  if (!res.ok) throw new Error(`discord member ${res.status}`);
  const roles = ((await res.json()) as { roles: string[] }).roles;
  cacheMembro.set(chave, { at: Date.now(), roles });
  return roles;
}

/* ───────── Decisão ───────── */

/** Nível de acesso da pessoa num servidor da lista dela (vinda do login do Discord). */
export async function accessFor(userId: string, guild: DiscordGuild): Promise<AccessLevel | null> {
  if (canManage(guild)) return "admin";
  const permitidos = await accessRoleIds(guild.id);
  if (!permitidos.length) return null;
  const meus = await memberRoleIds(guild.id, userId);
  return meus?.some((r) => permitidos.includes(r)) ? "role" : null;
}

/** Todos os servidores que a pessoa pode configurar, com o nível de cada um. */
export async function accessibleGuilds(userId: string, guilds: DiscordGuild[]): Promise<(DiscordGuild & { access: AccessLevel })[]> {
  const comCargos = await guildsWithAccessRoles().catch(() => new Set<string>());
  const out = await Promise.all(
    guilds.map(async (gd) => {
      if (canManage(gd)) return { ...gd, access: "admin" as const };
      if (!comCargos.has(gd.id)) return null;
      const nivel = await accessFor(userId, gd).catch(() => null);
      return nivel ? { ...gd, access: nivel } : null;
    }),
  );
  return out.filter((x): x is DiscordGuild & { access: AccessLevel } => x !== null);
}
