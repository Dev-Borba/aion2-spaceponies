import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { mapRepo, prepararPrint, regionNameSchema, requireMapStaff } from "@/lib/data/map";

export const dynamic = "force-dynamic";

/** Staff: nova região com o print do mapa (multipart: name, image). */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const staff = await requireMapStaff();
    const form = await req.formData().catch(() => {
      throw new HttpError(400, "Envie o nome e o print da região.");
    });
    const name = regionNameSchema.safeParse(form.get("name") ?? "");
    if (!name.success) throw new HttpError(400, name.error.issues[0]?.message ?? "Nome inválido");
    const region = await mapRepo().createRegion(staff.userId, name.data, await prepararPrint(form.get("image")));
    return NextResponse.json({ region }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
