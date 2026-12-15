import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { getWeeklySettings, horarios, quemMaisSubiu, saveWeeklySettings, weeklyUpdate } from "@/lib/data/legion-weekly";
import { assertBotGuild, recursos } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [settings, preview, r] = await Promise.all([getWeeklySettings(guildId), quemMaisSubiu(), recursos(guildId).catch(() => null)]);
    return NextResponse.json(
      { settings, preview, nextPostAt: new Date(horarios().proxima).toISOString(), channels: r?.channels ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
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
    const parsed = weeklyUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = parsed.data.settings;
    const r = await recursos(guildId).catch(() => {
      throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
    });
    if (r && s.channelId && !r.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
    return NextResponse.json({ settings: await saveWeeklySettings(guildId, session.user.id, parsed.data.expectedRevision, s) });
  } catch (e) {
    return errorResponse(e);
  }
}
