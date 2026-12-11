import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { publishAnnouncement, revisionBody, unpublishAnnouncement } from "@/lib/data/announcements";
import { assertBotGuild, idValido } from "../../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

/** Publica agora no Discord. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Anúncio inválido.");
    const { session } = await requireGuildAccess(guildId);
    const parsed = revisionBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    return NextResponse.json({ announcement: await publishAnnouncement(guildId, session.user.id, id, parsed.data.expectedRevision) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Apaga a mensagem do Discord; o anúncio volta a ser rascunho. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Anúncio inválido.");
    const { session } = await requireGuildAccess(guildId);
    const rev = Number(new URL(req.url).searchParams.get("revision"));
    if (!Number.isInteger(rev) || rev < 1) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    return NextResponse.json({ announcement: await unpublishAnnouncement(guildId, session.user.id, id, rev) });
  } catch (e) {
    return errorResponse(e);
  }
}
