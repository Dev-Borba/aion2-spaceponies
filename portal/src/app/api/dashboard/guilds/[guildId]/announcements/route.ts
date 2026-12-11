import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { announcementInput, createAnnouncement, listAnnouncements, validarAnuncio } from "@/lib/data/announcements";
import { assertBotGuild, conferirAnuncioNoServidor, recursos } from "../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [announcements, res] = await Promise.all([listAnnouncements(guildId), recursos(guildId).catch(() => null)]);
    const resources = res ? { channels: res.channels, roles: res.roles.map(({ id, name, color }) => ({ id, name, color })) } : null;
    return NextResponse.json({ announcements, resources }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAccess(guildId);
    const parsed = announcementInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const a = validarAnuncio(parsed.data);
    await conferirAnuncioNoServidor(guildId, a);
    return NextResponse.json({ announcement: await createAnnouncement(guildId, session.user.id, a) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
