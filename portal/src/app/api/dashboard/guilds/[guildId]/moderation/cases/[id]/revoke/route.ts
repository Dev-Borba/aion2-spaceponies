import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { revogarCaso, revokeWarning } from "@/lib/data/moderation";
import { assertBotGuild, idValido } from "../../../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

/** Revoga uma advertência (o caso continua no histórico como revogado). */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Caso inválido.");
    const { session } = await requireGuildAccess(guildId);
    const parsed = revogarCaso.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    return NextResponse.json({ case: await revokeWarning(guildId, session.user.id, id, parsed.data.expectedRevision, parsed.data.reason) });
  } catch (e) {
    return errorResponse(e);
  }
}
