import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { lerId, mapRepo, prepararPrint, regionNameSchema, requireMapStaff } from "@/lib/data/map";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Staff: renomeia a região e/ou troca o print (multipart: name?, image?). */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = lerId((await ctx.params).id);
    const staff = await requireMapStaff();
    const form = await req.formData().catch(() => {
      throw new HttpError(400, "Nada para mudar.");
    });
    const change: { name?: string; print?: Awaited<ReturnType<typeof prepararPrint>> } = {};
    const rawName = form.get("name");
    if (typeof rawName === "string" && rawName.trim()) {
      const name = regionNameSchema.safeParse(rawName);
      if (!name.success) throw new HttpError(400, name.error.issues[0]?.message ?? "Nome inválido");
      change.name = name.data;
    }
    const file = form.get("image");
    if (file && typeof file !== "string" && file.size > 0) change.print = await prepararPrint(file);
    if (!change.name && !change.print) throw new HttpError(400, "Nada para mudar.");
    return NextResponse.json({ region: await mapRepo().updateRegion(staff.userId, id, change) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff: apaga a região e todos os pontos dela. */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = lerId((await ctx.params).id);
    const staff = await requireMapStaff();
    await mapRepo().deleteRegion(staff.userId, id);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
