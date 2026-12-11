import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { guildResources } from "@/lib/auth/discord";
import { env } from "@/lib/env";
import { getLeave, leaveSave, saveLeave, validarLeave } from "@/lib/data/leave";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só se despede no servidor da SpacePonies.");
}

/** Canais lidos com o token do bot. Sem token (desenvolvimento): null. */
async function recursos(guildId: string) {
  if (!env.DISCORD_BOT_TOKEN) return null;
  const res = await guildResources(guildId);
  return { channels: res.channels.map(({ id, name }) => ({ id, name })), roles: [] };
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [settings, resources] = await Promise.all([getLeave(guildId), recursos(guildId).catch(() => null)]);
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
    const parsed = leaveSave.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = validarLeave(parsed.data.settings);
    if (s.channelId) {
      const r = await recursos(guildId).catch(() => {
        throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
      });
      if (r && !r.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
    }
    return NextResponse.json({ settings: await saveLeave(guildId, session.user.id, parsed.data.expectedRevision, s) });
  } catch (e) {
    return errorResponse(e);
  }
}
