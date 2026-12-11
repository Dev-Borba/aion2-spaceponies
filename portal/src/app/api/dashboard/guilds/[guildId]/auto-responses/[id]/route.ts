import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { autoResponseUpdate, deleteAutoResponse, updateAutoResponse, validarResposta } from "@/lib/data/auto-responses";
import { assertBotGuild, assertCanal } from "../shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };

function idValido(id: string) {
  if (!/^[1-9]\d{0,17}$/.test(id)) throw new HttpError(400, "Resposta automática inválida.");
  return id;
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id);
    const { session } = await requireGuildAccess(guildId);
    const parsed = autoResponseUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = validarResposta(parsed.data.settings);
    await assertCanal(guildId, s.channelId);
    return NextResponse.json({ response: await updateAutoResponse(guildId, session.user.id, id, parsed.data.expectedRevision, s) });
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
    await deleteAutoResponse(guildId, session.user.id, id, rev);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
