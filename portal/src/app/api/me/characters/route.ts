import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireMember } from "@/lib/auth/guard";
import { characterInputSchema, charactersRepo } from "@/lib/data/characters";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await requireMember();
    return NextResponse.json({ characters: await charactersRepo().listByOwner(session.user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const session = await requireMember();
    const parsed = characterInputSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const character = await charactersRepo().create(session.user.id, parsed.data);
    return NextResponse.json({ character }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
