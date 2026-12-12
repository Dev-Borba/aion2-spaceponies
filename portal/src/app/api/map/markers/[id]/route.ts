import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { lerId, mapRepo, markerPatchSchema, requireMapMember } from "@/lib/data/map";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Quem marcou, ou a staff: muda categoria, nome, anotação ou posição. */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = lerId((await ctx.params).id);
    const v = await requireMapMember();
    const parsed = markerPatchSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Dados inválidos");
    return NextResponse.json({ marker: await mapRepo().updateMarker(v.userId, id, parsed.data, v.staff) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Quem marcou, ou a staff: apaga o ponto. */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = lerId((await ctx.params).id);
    const v = await requireMapMember();
    await mapRepo().deleteMarker(v.userId, id, v.staff);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
