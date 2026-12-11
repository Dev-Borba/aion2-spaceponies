import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { deleteEventLog, eventLogUpdate, updateEventLog, validarLogs } from "@/lib/data/event-logs";
import { assertBotGuild, idValido } from "../../role-panels/shared";
import { conferirCanais } from "../shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const parsed = eventLogUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = validarLogs(parsed.data.settings);
    await conferirCanais(guildId, s);
    return NextResponse.json({ config: await updateEventLog(guildId, session.user.id, id, parsed.data.expectedRevision, s) });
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
    await deleteEventLog(guildId, session.user.id, id, rev);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
