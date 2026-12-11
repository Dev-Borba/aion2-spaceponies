import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { botTopRolePosition, guildResources } from "@/lib/auth/discord";
import { env } from "@/lib/env";
import { getWelcome, saveWelcome, validarWelcome, welcomeSave } from "@/lib/data/welcome";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só dá boas-vindas no servidor da SpacePonies.");
}

/** Canais e cargos lidos com o token do bot. Sem token (desenvolvimento): null. */
async function recursos(guildId: string) {
  if (!env.DISCORD_BOT_TOKEN) return null;
  const [res, topo] = await Promise.all([guildResources(guildId), botTopRolePosition(guildId).catch(() => null)]);
  return {
    channels: res.channels.map(({ id, name }) => ({ id, name })),
    // `assignable`: a MABEL só consegue dar cargos abaixo do cargo mais alto dela.
    roles: res.roles.map(({ id, name, color, position }) => ({ id, name, color, assignable: topo === null ? true : position < topo })),
  };
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [settings, resources] = await Promise.all([getWelcome(guildId), recursos(guildId).catch(() => null)]);
    return NextResponse.json({ settings, resources }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAccess(guildId);
    const parsed = welcomeSave.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = validarWelcome(parsed.data.settings, guildId);
    const r = await recursos(guildId).catch(() => {
      throw new HttpError(502, "Não consegui ler os canais e cargos do servidor. Confira se a MABEL está nele.");
    });
    if (r) {
      if (s.channelId && !r.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
      if (s.autoroleId) {
        const role = r.roles.find((x) => x.id === s.autoroleId);
        if (!role) throw new HttpError(422, "Escolha um cargo deste servidor.");
        if (s.autoroleEnabled && !role.assignable) throw new HttpError(422, `A MABEL não consegue dar o cargo “${role.name}”: ele está acima do cargo dela. Suba o cargo da MABEL nas configurações do servidor.`);
      }
    }
    return NextResponse.json({ settings: await saveWelcome(guildId, session.user.id, parsed.data.expectedRevision, s) });
  } catch (e) {
    return errorResponse(e);
  }
}
