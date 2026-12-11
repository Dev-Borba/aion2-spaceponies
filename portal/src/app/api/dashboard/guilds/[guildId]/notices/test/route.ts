import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { getNoticeSettings, recordTestNotice } from "@/lib/data/notices";
import { assertBotGuild } from "../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };
const ultimoTeste = new Map<string, number>();

/** Manda um aviso de teste no canal de avisos salvo. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId } = await params;
    assertBotGuild(guildId);
    const { session } = await requireGuildAccess(guildId);
    if ((ultimoTeste.get(guildId) ?? 0) > Date.now()) throw new HttpError(429, "Espere alguns segundos antes de mandar outro teste.");
    ultimoTeste.set(guildId, Date.now() + 10_000);
    const s = await getNoticeSettings(guildId);
    if (!s.channelId) throw new HttpError(422, "Salve um canal de avisos antes de testar.");
    try {
      await botWrite("POST", `/channels/${s.channelId}/messages`, {
        content: s.mentionRoleId ? `<@&${s.mentionRoleId}>` : undefined,
        embeds: [
          {
            color: 0xe67e22,
            title: "⚠️ Aviso de teste",
            description: `Tudo certo! É aqui que a MABEL vai avisar quando não conseguir fazer algo (falta de permissão, canal apagado, envio que falhou).\nTeste pedido por <@${session.user.id}> no site.`,
            footer: { text: "Avisos da MABEL" },
            timestamp: new Date().toISOString(),
          },
        ],
        allowed_mentions: { parse: [], roles: s.mentionRoleId ? [s.mentionRoleId] : [] },
      });
    } catch (e) {
      await recordTestNotice(guildId, false).catch(() => {});
      if (e instanceof DiscordWriteError && (e.status === 403 || e.code === 50001 || e.code === 50013)) throw new HttpError(422, "A MABEL não consegue escrever nesse canal. Ela precisa de Ver canal, Enviar mensagens e Inserir links.");
      if (e instanceof DiscordWriteError && e.code === 10003) throw new HttpError(422, "O canal de avisos não existe mais. Escolha outro.");
      throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
    }
    await recordTestNotice(guildId, true);
    return NextResponse.json({ sent: true });
  } catch (e) {
    return errorResponse(e);
  }
}
