import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { memberNames } from "@/lib/auth/discord";
import { createTempVoice, listTempRooms, listTempVoice, tempVoiceSettings, validarSalas } from "@/lib/data/temp-voice";
import { assertBotGuild, recursos } from "../role-panels/shared";
import { conferirSalas } from "./shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [configs, rooms, r] = await Promise.all([listTempVoice(guildId), listTempRooms(guildId), recursos(guildId).catch(() => null)]);
    const names = await memberNames(guildId, rooms.flatMap((x) => (x.ownerId ? [x.ownerId] : []))).catch(() => ({}));
    return NextResponse.json({ configs, rooms, names, voices: r?.voices ?? null, categories: r?.categories ?? null, channels: r?.channels.map(({ id, name }) => ({ id, name })) ?? null }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = tempVoiceSettings.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = validarSalas(parsed.data);
    await conferirSalas(guildId, s);
    return NextResponse.json({ config: await createTempVoice(guildId, session.user.id, s) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
