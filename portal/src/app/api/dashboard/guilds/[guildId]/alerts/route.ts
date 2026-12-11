import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { guildResources } from "@/lib/auth/discord";
import { botAlertInput, botEvents, deleteBotAlert, getBotAlerts, saveBotAlert, type BotEventId } from "@/lib/data/bot";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

/** O bot atende um único servidor (DISCORD_GUILD_ID no bot = SPACEPONIES_GUILD_ID no portal). */
function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só envia alertas no servidor da SpacePonies.");
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    return NextResponse.json({ alerts: await getBotAlerts(guildId) }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = botAlertInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = parsed.data;
    // Canal e cargo precisam existir no servidor (lidos com o token do bot, só no servidor).
    if (env.DISCORD_BOT_TOKEN && (s.channelId || s.roleId)) {
      const res = await guildResources(guildId).catch(() => null);
      if (res) {
        if (s.channelId && !res.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Canal não encontrado neste servidor.");
        if (s.roleId && !res.roles.some((r) => r.id === s.roleId)) throw new HttpError(422, "Cargo não encontrado ou não pode ser mencionado.");
      }
    }
    await saveBotAlert(guildId, session.user.id, s);
    return NextResponse.json({ alerts: await getBotAlerts(guildId) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAccess(guildId);
    const eventId = new URL(req.url).searchParams.get("eventId");
    if (!botEvents.some((e) => e.id === eventId)) throw new HttpError(400, "Evento desconhecido");
    await deleteBotAlert(guildId, session.user.id, eventId as BotEventId);
    return NextResponse.json({ alerts: await getBotAlerts(guildId) });
  } catch (e) {
    return errorResponse(e);
  }
}
