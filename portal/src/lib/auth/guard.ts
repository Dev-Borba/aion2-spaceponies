import "server-only";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { fetchGuilds, type DiscordGuild } from "./discord";
import { accessFor, type AccessLevel } from "./access";
import { getSession, type Session } from "./session";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Garante sessão válida e acesso ao servidor: Gerenciar Servidor ("admin")
 * ou um dos cargos com acesso ao site ("role"), conferido pelo bot.
 */
export async function requireGuildAccess(guildId: string): Promise<{ session: Session; guild: DiscordGuild; access: AccessLevel }> {
  if (!/^\d{5,25}$/.test(guildId)) throw new HttpError(400, "guildId inválido");
  const session = await getSession();
  if (!session) throw new HttpError(401, "Não autenticado");
  const guilds = await fetchGuilds(session.accessToken).catch(() => {
    throw new HttpError(502, "Falha ao consultar o Discord");
  });
  const guild = guilds.find((g) => g.id === guildId);
  const access = guild
    ? await accessFor(session.user.id, guild).catch(() => {
        throw new HttpError(502, "Falha ao consultar o Discord");
      })
    : null;
  if (!guild || !access) throw new HttpError(403, "Sem permissão neste servidor");
  return { session, guild, access };
}

/** Só quem tem Gerenciar Servidor (para mudar quem tem acesso ao site). */
export async function requireGuildAdmin(guildId: string) {
  const r = await requireGuildAccess(guildId);
  if (r.access !== "admin") throw new HttpError(403, "Só quem tem Gerenciar Servidor pode mudar quem tem acesso ao site.");
  return r;
}

/** Garante sessão válida e, se SPACEPONIES_GUILD_ID estiver configurado, que o usuário é membro do servidor. */
export async function requireMember(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new HttpError(401, "Entre com o Discord para continuar");
  if (!env.SPACEPONIES_GUILD_ID && process.env.NODE_ENV === "production") throw new HttpError(503, "Cadastro de personagens desativado: SPACEPONIES_GUILD_ID não configurado");
  if (env.SPACEPONIES_GUILD_ID) {
    const guilds = await fetchGuilds(session.accessToken).catch(() => {
      throw new HttpError(502, "Falha ao consultar o Discord");
    });
    if (!guilds.some((g) => g.id === env.SPACEPONIES_GUILD_ID)) throw new HttpError(403, "Só membros do Discord da SpacePonies podem cadastrar personagens");
  }
  return session;
}

/** Proteção CSRF para métodos de escrita: Origin precisa ser o próprio portal. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const expected = new URL(env.NEXT_PUBLIC_SITE_URL).origin;
  if (!origin || origin !== expected) throw new HttpError(403, "Origem inválida");
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[api]", e);
  return NextResponse.json({ error: "Erro interno" }, { status: 500 });
}
