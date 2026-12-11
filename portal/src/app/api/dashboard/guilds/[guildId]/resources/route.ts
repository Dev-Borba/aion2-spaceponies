import { NextResponse } from "next/server";
import { errorResponse, requireGuildAccess } from "@/lib/auth/guard";
import { guildResources } from "@/lib/auth/discord";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Canais e cargos da guild, lidos no servidor com o token do bot (nunca exposto). */
export async function GET(_req: Request, { params }: { params: Promise<{ guildId: string }> }) {
  try {
    const { guildId } = await params;
    await requireGuildAccess(guildId);
    if (!env.DISCORD_BOT_TOKEN) return NextResponse.json({ available: false, reason: "DISCORD_BOT_TOKEN não configurado" }, { status: 200 });
    try {
      const { channels, roles } = await guildResources(guildId);
      return NextResponse.json({ available: true, channels: channels.map(({ id, name }) => ({ id, name })), roles: roles.map(({ id, name, color }) => ({ id, name, color })) });
    } catch {
      return NextResponse.json({ available: false, reason: "A MABEL não está neste servidor ou não tem acesso aos canais" });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
