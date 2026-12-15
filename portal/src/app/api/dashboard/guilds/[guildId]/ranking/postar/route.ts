import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { DiscordWriteError } from "@/lib/auth/discord";
import { getWeeklySettings, motivoDoErro, postarRanking } from "@/lib/data/legion-weekly";
import { assertBotGuild } from "../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };
const ultimo = new Map<string, number>();

/** Posta agora, no canal salvo, uma prévia do ranking (não conta como o post da semana). */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    if ((ultimo.get(guildId) ?? 0) > Date.now()) throw new HttpError(429, "Espere alguns segundos antes de postar de novo.");
    ultimo.set(guildId, Date.now() + 30_000);
    const s = await getWeeklySettings(guildId);
    if (!s.channelId) throw new HttpError(422, "Salve um canal antes de postar.");
    try {
      const total = await postarRanking(s.channelId, true);
      return NextResponse.json({ sent: true, total });
    } catch (e) {
      if (e instanceof DiscordWriteError) throw new HttpError(e.status >= 500 || e.status === 429 ? 502 : 422, motivoDoErro(e));
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
