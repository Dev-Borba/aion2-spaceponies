import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess, requireGuildAdmin } from "@/lib/auth/guard";
import { accessUpdate, getAccessRoles, setAccessRoles } from "@/lib/data/dashboard-access";
import { assertBotGuild, recursos } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

/** Lista os cargos com acesso ao site. Quem entrou por cargo pode ver, mas não mudar. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { access } = await requireGuildAccess(guildId);
    const [roleIds, r] = await Promise.all([getAccessRoles(guildId), recursos(guildId).catch(() => null)]);
    return NextResponse.json({ roleIds, roles: r?.roles.map(({ id, name, color }) => ({ id, name, color })) ?? null, canEdit: access === "admin" }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAdmin(guildId);
    const parsed = accessUpdate.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const r = await recursos(guildId).catch(() => {
      throw new HttpError(502, "Não consegui ler os cargos do servidor. Confira se a MABEL está nele.");
    });
    if (r) {
      const validos = new Set(r.roles.map((x) => x.id));
      if (parsed.data.roleIds.some((x) => !validos.has(x))) throw new HttpError(422, "Escolha cargos deste servidor (cargos de bots não valem).");
    }
    return NextResponse.json({ roleIds: await setAccessRoles(guildId, session.user.id, parsed.data.before, parsed.data.roleIds) });
  } catch (e) {
    return errorResponse(e);
  }
}
