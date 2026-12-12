import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/guard";
import { mapRepo, mapViewer } from "@/lib/data/map";

export const dynamic = "force-dynamic";

/** Regiões do mapa e o que quem está vendo pode fazer. */
export async function GET() {
  try {
    const [regions, { userId: _userId, ...viewer }] = await Promise.all([mapRepo().listRegions(), mapViewer()]);
    return NextResponse.json({ regions, viewer }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
