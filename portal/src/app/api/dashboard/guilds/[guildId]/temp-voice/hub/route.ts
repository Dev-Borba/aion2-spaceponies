import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { assertBotGuild, recursos } from "../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };
const corpo = z.object({ name: z.string().max(200), categoryId: z.string().regex(/^\d{17,20}$/).nullable() });

/** Cria no Discord o canal de voz onde as pessoas entram para ganhar uma sala. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const parsed = corpo.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Dados inválidos. Recarregue a página.");
    const name = parsed.data.name.replace(/[\r\n\t]+/g, " ").trim();
    if (!name || name.length > 100) throw new HttpError(422, "O nome do canal deve ter entre 1 e 100 caracteres.");
    const r = await recursos(guildId).catch(() => null);
    if (parsed.data.categoryId && r && !r.categories.some((c) => c.id === parsed.data.categoryId)) throw new HttpError(422, "Escolha uma categoria deste servidor.");
    const canal = await botWrite<{ id: string; name: string; parent_id: string | null }>("POST", `/guilds/${guildId}/channels`, { name, type: 2, parent_id: parsed.data.categoryId }).catch((e) => {
      if (e instanceof DiscordWriteError && (e.status === 403 || e.code === 50013 || e.code === 50001)) throw new HttpError(422, "A MABEL não tem permissão para criar canais. Ela precisa de Gerenciar canais.");
      if (e instanceof DiscordWriteError && e.code === 30013) throw new HttpError(422, "O servidor chegou ao limite de canais do Discord.");
      throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
    });
    return NextResponse.json({ channel: { id: canal!.id, name: canal!.name, parentId: canal!.parent_id } }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
