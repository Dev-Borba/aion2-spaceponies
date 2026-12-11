import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { publishTicketPanel, unpublishTicketPanel } from "@/lib/data/ticket-panels";
import { assertBotGuild, idValido } from "../../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };
const corpo = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646) });

/** Publica (ou atualiza) o painel no Discord. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const parsed = corpo.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    return NextResponse.json({ panel: await publishTicketPanel(guildId, session.user.id, id, parsed.data.expectedRevision) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Tira a mensagem do Discord; o painel volta a ser rascunho. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const rev = Number(new URL(req.url).searchParams.get("revision"));
    if (!Number.isInteger(rev) || rev < 1) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    return NextResponse.json({ panel: await unpublishTicketPanel(guildId, session.user.id, id, rev) });
  } catch (e) {
    return errorResponse(e);
  }
}
