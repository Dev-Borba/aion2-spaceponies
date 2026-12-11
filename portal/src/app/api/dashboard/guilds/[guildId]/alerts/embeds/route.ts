import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { alertEmbedInput, alertEventNames, getAlertEmbeds, saveAlertEmbed, validarAlertEmbed } from "@/lib/data/alert-embeds";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só envia alertas no servidor da SpacePonies.");
}

/** Mensagem personalizada de cada alerta (mesma tabela que o bot lê no envio). */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    return NextResponse.json({ embeds: await getAlertEmbeds(guildId), eventNames: alertEventNames }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = alertEmbedInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const { eventId, expectedRevision, template } = parsed.data;
    const valid = validarAlertEmbed(eventId, template);
    const embed = await saveAlertEmbed(guildId, session.user.id, eventId, valid, expectedRevision);
    return NextResponse.json({ embed });
  } catch (e) {
    return errorResponse(e);
  }
}
