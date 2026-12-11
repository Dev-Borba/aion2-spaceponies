import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { createTicketPanel, listTicketPanels, ticketCounts, ticketPanelInput, validarPainelTicket } from "@/lib/data/ticket-panels";
import { assertBotGuild, conferirTicketNoServidor, recursos } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [panels, resources, counts] = await Promise.all([listTicketPanels(guildId), recursos(guildId).catch(() => null), ticketCounts(guildId)]);
    return NextResponse.json({ panels, resources, counts }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = ticketPanelInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const emojis = await conferirTicketNoServidor(guildId, parsed.data);
    const p = validarPainelTicket(parsed.data, guildId, emojis);
    return NextResponse.json({ panel: await createTicketPanel(guildId, session.user.id, p) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
