import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireMember } from "@/lib/auth/guard";
import { characterInputSchema, charactersRepo } from "@/lib/data/characters";
import { conferirPersonagem } from "@/lib/data/legion-refresh";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function idFrom(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new HttpError(400, "id inválido");
  return id;
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = await idFrom(ctx);
    const session = await requireMember();
    const parsed = characterInputSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const updated = await charactersRepo().update(session.user.id, id, parsed.data);
    await conferirPersonagem(id);
    const character = (await charactersRepo().listByOwner(session.user.id)).find((c) => c.id === id) ?? updated;
    return NextResponse.json({ character });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = await idFrom(ctx);
    const session = await requireMember();
    await charactersRepo().remove(session.user.id, id);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
