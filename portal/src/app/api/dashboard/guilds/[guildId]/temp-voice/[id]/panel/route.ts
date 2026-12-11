import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { getTempVoice, setTempVoicePanel } from "@/lib/data/temp-voice";
import { painelFixo } from "@/lib/data/temp-voice-panel";
import { assertBotGuild, idValido, recursos } from "../../../role-panels/shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string; id: string }> };
const corpo = z.object({ channelId: z.string().regex(/^\d{17,20}$/) });

const semPermissao = (e: unknown) => e instanceof DiscordWriteError && (e.status === 403 || e.code === 50001 || e.code === 50013);
const naoExiste = (e: unknown) => e instanceof DiscordWriteError && (e.code === 10008 || e.code === 10003 || e.status === 404);

/** Publica (ou atualiza) o painel com o botão "Criar sala" e os controles. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Configuração inválida.");
    const { session } = await requireGuildAccess(guildId);
    const parsed = corpo.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, "Escolha um canal de texto.");
    const { channelId } = parsed.data;
    const config = await getTempVoice(guildId, id);
    const r = await recursos(guildId).catch(() => {
      throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
    });
    if (r && !r.channels.some((c) => c.id === channelId)) throw new HttpError(422, "Escolha um canal de texto deste servidor.");

    const msg = painelFixo(config.id, config.hubChannelId);
    const erroDiscord = (e: unknown): never => {
      if (semPermissao(e)) throw new HttpError(422, "A MABEL não consegue escrever nesse canal. Ela precisa de Ver canal, Enviar mensagens e Inserir links.");
      throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
    };

    let messageId: string | null = null;
    // Mesmo canal: atualiza a mensagem que já existe.
    if (config.panelChannelId === channelId && config.panelMessageId) {
      messageId = await botWrite<{ id: string }>("PATCH", `/channels/${channelId}/messages/${config.panelMessageId}`, msg).then(
        (m) => m!.id,
        (e) => (naoExiste(e) ? null : erroDiscord(e)),
      );
    }
    if (!messageId) {
      const m = await botWrite<{ id: string }>("POST", `/channels/${channelId}/messages`, msg).catch(erroDiscord);
      messageId = m!.id;
      // Mudou de canal: apaga o painel antigo.
      if (config.panelChannelId && config.panelMessageId && config.panelChannelId !== channelId) {
        await botWrite("DELETE", `/channels/${config.panelChannelId}/messages/${config.panelMessageId}`).catch(() => {});
      }
    }

    return NextResponse.json({ config: await setTempVoicePanel(guildId, session.user.id, id, channelId, messageId) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Tira o painel do Discord. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    assertSameOrigin(req);
    const { guildId, id } = await params;
    assertBotGuild(guildId);
    idValido(id, "Configuração inválida.");
    const { session } = await requireGuildAccess(guildId);
    const config = await getTempVoice(guildId, id);
    if (config.panelChannelId && config.panelMessageId) {
      await botWrite("DELETE", `/channels/${config.panelChannelId}/messages/${config.panelMessageId}`).catch((e) => {
        if (naoExiste(e)) return;
        if (semPermissao(e)) throw new HttpError(422, "A MABEL não consegue apagar a mensagem do painel. Apague no Discord e tente de novo.");
        throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
      });
    }
    return NextResponse.json({ config: await setTempVoicePanel(guildId, session.user.id, id, null, null) });
  } catch (e) {
    return errorResponse(e);
  }
}
