import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { createEventLog, eventLogSettings, listEventLogs, validarLogs } from "@/lib/data/event-logs";
import { assertBotGuild, recursos } from "../role-panels/shared";
import { conferirCanais } from "./shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [configs, resources] = await Promise.all([listEventLogs(guildId), recursos(guildId).catch(() => null)]);
    return NextResponse.json({ configs, channels: resources?.channels ?? null }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = eventLogSettings.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = validarLogs(parsed.data);
    await conferirCanais(guildId, s);
    return NextResponse.json({ config: await createEventLog(guildId, session.user.id, s) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
