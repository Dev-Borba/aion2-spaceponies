import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { memberNames } from "@/lib/auth/discord";
import { casosFiltro, listCases } from "@/lib/data/moderation";
import { assertBotGuild } from "../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

/** Casos de moderação, 25 por página, do mais novo para o mais antigo. */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const q = new URL(req.url).searchParams;
    const f = casosFiltro.safeParse({ state: q.get("state") ?? undefined, action: q.get("action") ?? undefined, member: q.get("member") || null, before: q.get("before") || null });
    if (!f.success) throw new HttpError(400, "Filtro inválido.");
    const { cases, next } = await listCases(guildId, f.data);
    const ids = cases.flatMap((c) => [c.targetUserId, c.createdBy, c.revokedBy ?? ""]).filter(Boolean);
    const names = await memberNames(guildId, ids).catch(() => ({}));
    return NextResponse.json({ cases, next, names }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
