import "server-only";
import { env } from "@/lib/env";

/** Endpoints públicos e documentados da API do Discord (v10). */
const API = "https://discord.com/api/v10";
export const OAUTH_SCOPES = ["identify", "guilds"];
const MANAGE_GUILD = BigInt(0x20);
const ADMINISTRATOR = BigInt(0x8);

export const redirectUri = () => new URL("/api/auth/discord/callback", env.NEXT_PUBLIC_SITE_URL).toString();

export function authorizeUrl(state: string) {
  const u = new URL("https://discord.com/oauth2/authorize");
  u.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", redirectUri());
  u.searchParams.set("scope", OAUTH_SCOPES.join(" "));
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "none");
  return u.toString();
}

export async function exchangeCode(code: string) {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  return (await res.json()) as { access_token: string; expires_in: number; token_type: string; scope: string };
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}
export interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
}

async function userApi<T>(path: string, token: string) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, next: { revalidate: 30 } });
  if (!res.ok) throw new Error(`discord ${path} ${res.status}`);
  return (await res.json()) as T;
}

export const fetchUser = (token: string) => userApi<DiscordUser>("/users/@me", token);
export const fetchGuilds = (token: string) => userApi<DiscordGuild[]>("/users/@me/guilds", token);

export function canManage(g: DiscordGuild) {
  const p = BigInt(g.permissions);
  return g.owner || (p & MANAGE_GUILD) === MANAGE_GUILD || (p & ADMINISTRATOR) === ADMINISTRATOR;
}

export async function manageableGuilds(token: string) {
  return (await fetchGuilds(token)).filter(canManage);
}

export const avatarUrl = (u: DiscordUser) => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null);
export const guildIconUrl = (g: DiscordGuild) => (g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=96` : null);

/** Requisições com o token do BOT (somente servidor) — canais e cargos de uma guild. */
async function botApi<T>(path: string) {
  if (!env.DISCORD_BOT_TOKEN) throw new Error("DISCORD_BOT_TOKEN não configurado");
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, next: { revalidate: 30 } });
  if (!res.ok) throw new Error(`discord bot ${path} ${res.status}`);
  return (await res.json()) as T;
}

export type GuildChannel = { id: string; name: string; type: number; position: number; parent_id: string | null };
export type GuildRole = { id: string; name: string; color: number; position: number; managed: boolean };

export type GuildEmoji = { id: string; name: string; animated?: boolean; available?: boolean };

/** Emojis próprios do servidor, para o botão dos sorteios. */
export async function guildEmojis(guildId: string) {
  const list = await botApi<GuildEmoji[]>(`/guilds/${guildId}/emojis`);
  return list.filter((e) => e.available !== false).map((e) => ({ id: e.id, name: e.name, animated: Boolean(e.animated) }));
}

export async function guildResources(guildId: string) {
  const [channels, roles] = await Promise.all([botApi<GuildChannel[]>(`/guilds/${guildId}/channels`), botApi<GuildRole[]>(`/guilds/${guildId}/roles`)]);
  return {
    // 0 = texto, 5 = anúncios
    channels: channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position),
    // 4 = categoria (onde ficam os canais dos tickets)
    categories: channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position),
    // 2 = voz (salas temporárias)
    voices: channels.filter((c) => c.type === 2).sort((a, b) => a.position - b.position),
    roles: roles.filter((r) => !r.managed && r.name !== "@everyone").sort((a, b) => b.position - a.position),
  };
}

/** Posição do cargo mais alto da MABEL — ela só consegue dar cargos abaixo dele. */
export async function botTopRolePosition(guildId: string) {
  const me = await botApi<{ id: string }>("/users/@me");
  const [member, roles] = await Promise.all([botApi<{ roles: string[] }>(`/guilds/${guildId}/members/${me.id}`), botApi<GuildRole[]>(`/guilds/${guildId}/roles`)]);
  return Math.max(0, ...roles.filter((r) => member.roles.includes(r.id)).map((r) => r.position));
}

/** Erro do Discord ao escrever com o token do bot (status e código da API). */
export class DiscordWriteError extends Error {
  constructor(
    public status: number,
    public code: number | null,
  ) {
    super(`discord ${status}${code ? ` (${code})` : ""}`);
  }
}

/** Escrita com o token do BOT (somente servidor): enviar, editar e apagar mensagens. */
export async function botWrite<T = unknown>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T | null> {
  if (!env.DISCORD_BOT_TOKEN) throw new Error("DISCORD_BOT_TOKEN não configurado");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { code?: number } | null;
    throw new DiscordWriteError(res.status, err?.code ?? null);
  }
  return res.status === 204 ? null : ((await res.json()) as T);
}

/** IDs dos servidores onde a MABEL está (token do bot; guardado por 1 minuto). Sem token: null. */
let botGuildsCache: { at: number; ids: Set<string> } | null = null;
export async function botGuildIds(): Promise<Set<string> | null> {
  if (!env.DISCORD_BOT_TOKEN) return null;
  if (botGuildsCache && Date.now() - botGuildsCache.at < 60_000) return botGuildsCache.ids;
  const list = await botApi<{ id: string }[]>("/users/@me/guilds?limit=200");
  botGuildsCache = { at: Date.now(), ids: new Set(list.map((g) => g.id)) };
  return botGuildsCache.ids;
}

const nomesCache = new Map<string, { at: number; nome: string | null }>();

/** Nomes (apelido no servidor ou nome de usuário) para mostrar nos casos de moderação. Até 50 por vez. */
export async function memberNames(guildId: string, ids: string[]): Promise<Record<string, string>> {
  if (!env.DISCORD_BOT_TOKEN) return {};
  const out: Record<string, string> = {};
  const faltam = [...new Set(ids)].slice(0, 50).filter((id) => {
    const c = nomesCache.get(`${guildId}:${id}`);
    if (c && Date.now() - c.at < 10 * 60_000) {
      if (c.nome) out[id] = c.nome;
      return false;
    }
    return true;
  });
  await Promise.all(
    faltam.map(async (id) => {
      const res = await fetch(`${API}/guilds/${guildId}/members/${id}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, cache: "no-store" }).catch(() => null);
      let nome: string | null = null;
      if (res?.ok) {
        const m = (await res.json()) as { nick?: string | null; user: { username: string; global_name?: string | null } };
        nome = m.nick || m.user.global_name || m.user.username;
      } else if (res?.status === 404) {
        const u = await fetch(`${API}/users/${id}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, cache: "no-store" }).catch(() => null);
        if (u?.ok) {
          const x = (await u.json()) as { username: string; global_name?: string | null };
          nome = x.global_name || x.username;
        }
      } else return;
      nomesCache.set(`${guildId}:${id}`, { at: Date.now(), nome });
      if (nome) out[id] = nome;
    }),
  );
  return out;
}
