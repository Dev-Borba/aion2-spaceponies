import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { autoResponseSettings, createAutoResponse, listAutoResponses, validarResposta } from "@/lib/data/auto-responses";
import { assertBotGuild, assertCanal, canais } from "./shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [responses, channels] = await Promise.all([listAutoResponses(guildId), canais(guildId).catch(() => null)]);
    return NextResponse.json({ responses, channels }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAccess(guildId);
    const parsed = autoResponseSettings.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = validarResposta(parsed.data);
    await assertCanal(guildId, s.channelId);
    return NextResponse.json({ response: await createAutoResponse(guildId, session.user.id, s) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
