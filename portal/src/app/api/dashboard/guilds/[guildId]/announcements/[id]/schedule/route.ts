import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { lerHorario, scheduleAnnouncement, scheduleBody, unscheduleAnnouncement } from "@/lib/data/announcements";
import { assertBotGuild, idValido } from "../../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

/** Agenda (ou muda o horário). A MABEL publica sozinha no horário. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Anúncio inválido.");
    const { session } = await requireGuildAccess(guildId);
    const parsed = scheduleBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Dados inválidos. Recarregue a página.");
    const quando = lerHorario(parsed.data.at);
    return NextResponse.json({ announcement: await scheduleAnnouncement(guildId, session.user.id, id, parsed.data.expectedRevision, quando) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Cancela o agendamento; o anúncio continua como rascunho. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Anúncio inválido.");
    const { session } = await requireGuildAccess(guildId);
    const rev = Number(new URL(req.url).searchParams.get("revision"));
    if (!Number.isInteger(rev) || rev < 1) throw new HttpError(400, "Versão inválida. Recarregue a página.");
    return NextResponse.json({ announcement: await unscheduleAnnouncement(guildId, session.user.id, id, rev) });
  } catch (e) {
    return errorResponse(e);
  }
}
