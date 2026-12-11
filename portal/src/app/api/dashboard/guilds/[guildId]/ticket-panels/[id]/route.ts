import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { deleteTicketPanel, ticketPanelUpdate, updateTicketPanel, validarPainelTicket } from "@/lib/data/ticket-panels";
import { assertBotGuild, conferirTicketNoServidor, idValido } from "../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const parsed = ticketPanelUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const emojis = await conferirTicketNoServidor(guildId, parsed.data.panel);
    const p = validarPainelTicket(parsed.data.panel, guildId, emojis);
    return NextResponse.json({ panel: await updateTicketPanel(guildId, session.user.id, id, parsed.data.expectedRevision, p) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const rev = Number(new URL(req.url).searchParams.get("revision"));
    if (!Number.isInteger(rev) || rev < 1) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    await deleteTicketPanel(guildId, session.user.id, id, rev);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
