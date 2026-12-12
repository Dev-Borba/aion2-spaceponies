import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { getSession } from "@/lib/auth/session";
import { lerId, mapRepo, markerSchema, requireMapMember } from "@/lib/data/map";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Pontos de uma região. Nada do Discord de quem marcou é mostrado; só "mine" para quem está vendo. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const id = lerId((await ctx.params).id);
    const session = await getSession();
    return NextResponse.json({ markers: await mapRepo().listMarkers(id, session?.user.id ?? null) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Membro da SpacePonies: marca um ponto. */
export async function POST(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const id = lerId((await ctx.params).id);
    const member = await requireMapMember();
    const parsed = markerSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Dados inválidos");
    return NextResponse.json({ marker: await mapRepo().createMarker(member.userId, id, parsed.data) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
