import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { createPanel, listPanels, panelInput, validarPainel } from "@/lib/data/role-panels";
import { assertBotGuild, conferirNoServidor, recursos } from "./shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [panels, resources] = await Promise.all([listPanels(guildId), recursos(guildId).catch(() => null)]);
    return NextResponse.json({ panels, resources }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = panelInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const emojis = await conferirNoServidor(guildId, parsed.data);
    const p = validarPainel(parsed.data, guildId, emojis);
    return NextResponse.json({ panel: await createPanel(guildId, session.user.id, p) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
