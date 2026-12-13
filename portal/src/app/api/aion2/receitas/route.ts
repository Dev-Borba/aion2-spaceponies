import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/auth/guard";
import { lerReceita, receitasRepo, receitasViewer, requireReceitasStaff } from "@/lib/data/receitas";

export const dynamic = "force-dynamic";

/** Todas as receitas e se quem está vendo pode editar. */
export async function GET() {
  try {
    const [receitas, v] = await Promise.all([receitasRepo().listar(), receitasViewer()]);
    return NextResponse.json({ receitas, staff: v.staff, loggedIn: v.loggedIn }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff: nova receita. */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const staff = await requireReceitasStaff();
    const receita = await receitasRepo().criar(staff.userId, lerReceita(await req.json().catch(() => null)));
    return NextResponse.json({ receita }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
