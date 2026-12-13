import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { lerReceita, receitasRepo, requireReceitasStaff } from "@/lib/data/receitas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function lerId(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new HttpError(404, "Receita não encontrada.");
  return id;
}

/** Staff: edita a receita. */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const staff = await requireReceitasStaff();
    const receita = await receitasRepo().atualizar(staff.userId, await lerId(ctx), lerReceita(await req.json().catch(() => null)));
    return NextResponse.json({ receita });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff: apaga a receita. */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    await requireReceitasStaff();
    await receitasRepo().apagar(await lerId(ctx));
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
