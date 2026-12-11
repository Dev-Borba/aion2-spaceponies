import { after, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/guard";
import { charactersRepo } from "@/lib/data/characters";
import { atualizarAtrasados } from "@/lib/data/legion-refresh";

export const dynamic = "force-dynamic";

/** Ranking público da legião: só personagens marcados como públicos, sem dados do Discord. */
export async function GET() {
  try {
    after(atualizarAtrasados);
    return NextResponse.json({ characters: await charactersRepo().listPublic() }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return errorResponse(e);
  }
}
