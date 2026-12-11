import { NextResponse } from "next/server";
import { errorResponse, requireGuildAccess } from "@/lib/auth/guard";
import { listTickets } from "@/lib/data/ticket-panels";
import { assertBotGuild } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

/** Lista os tickets abertos ou fechados (os 100 mais recentes). */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const state = new URL(req.url).searchParams.get("state") === "closed" ? "closed" : "open";
    return NextResponse.json({ tickets: await listTickets(guildId, state) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
