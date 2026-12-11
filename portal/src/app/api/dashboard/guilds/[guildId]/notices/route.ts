import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { getNoticeSettings, listNotices, noticeUpdate, saveNoticeSettings } from "@/lib/data/notices";
import { assertBotGuild, recursos } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const before = new URL(req.url).searchParams.get("before");
    if (before && !/^[1-9]\d{0,18}$/.test(before)) throw new HttpError(400, "Página inválida.");
    const [settings, historico, r] = await Promise.all([getNoticeSettings(guildId), listNotices(guildId, before), before ? null : recursos(guildId).catch(() => null)]);
    return NextResponse.json(
      { settings, ...historico, channels: r?.channels ?? null, roles: r?.roles.map(({ id, name, color }) => ({ id, name, color })) ?? null },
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
    const parsed = noticeUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = parsed.data.settings;
    const r = await recursos(guildId).catch(() => {
      throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
    });
    if (r && s.channelId && !r.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");
    if (r && s.mentionRoleId && !r.roles.some((c) => c.id === s.mentionRoleId)) throw new HttpError(422, "Escolha um cargo deste servidor.");
    return NextResponse.json({ settings: await saveNoticeSettings(guildId, session.user.id, parsed.data.expectedRevision, s) });
  } catch (e) {
    return errorResponse(e);
  }
}
