import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { createRule, listRules, ruleSettings, validarRegra } from "@/lib/data/moderation";
import { assertBotGuild, recursos } from "../../role-panels/shared";
import { conferirExcecoes } from "../shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [rules, r] = await Promise.all([listRules(guildId), recursos(guildId).catch(() => null)]);
    return NextResponse.json(
      { rules, channels: r?.channels ?? null, categories: r?.categories ?? null, roles: r?.roles.map(({ id, name, color }) => ({ id, name, color })) ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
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
    const parsed = ruleSettings.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const s = validarRegra(parsed.data, guildId);
    await conferirExcecoes(guildId, s);
    return NextResponse.json({ rule: await createRule(guildId, session.user.id, s) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
