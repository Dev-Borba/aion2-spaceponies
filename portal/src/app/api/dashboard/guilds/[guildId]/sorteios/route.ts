import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError, requireGuildAccess } from "@/lib/auth/guard";
import { guildEmojis, guildResources } from "@/lib/auth/discord";
import { enfileirarSorteio, listSorteios, sorteioInput, validarBotao, validarModelos, validarRequisitos } from "@/lib/data/sorteios";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ guildId: string }> };

const TRINTA_DIAS = 30 * 86_400_000;

/** O bot atende um único servidor (DISCORD_GUILD_ID no bot = SPACEPONIES_GUILD_ID no portal). */
function assertBotGuild(guildId: string) {
  if (env.SPACEPONIES_GUILD_ID && guildId !== env.SPACEPONIES_GUILD_ID) throw new HttpError(400, "A MABEL só faz sorteios no servidor da SpacePonies.");
}

/** Canais, cargos e emojis lidos com o token do bot (só no servidor). Sem token: null (desenvolvimento). */
async function recursos(guildId: string) {
  if (!env.DISCORD_BOT_TOKEN) return null;
  const [res, emojis] = await Promise.all([guildResources(guildId), guildEmojis(guildId).catch(() => [])]).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais deste servidor. Confira se a MABEL está nele.");
  });
  return { channels: res.channels.map(({ id, name }) => ({ id, name })), roles: res.roles.map(({ id, name, color }) => ({ id, name, color })), emojis };
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { guildId } = await params;
    assertBotGuild(guildId);
    await requireGuildAccess(guildId);
    const [sorteios, res] = await Promise.all([listSorteios(guildId), recursos(guildId)]);
    return NextResponse.json({ sorteios, resources: res }, { headers: { "Cache-Control": "no-store" } });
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
    const parsed = sorteioInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Dados inválidos");
    const s = parsed.data;

    const fim = Date.parse(s.termino);
    const restante = fim - Date.now();
    if (!Number.isFinite(fim) || restante <= 0 || restante > TRINTA_DIAS) throw new HttpError(422, "Escolha uma data futura, dentro dos próximos 30 dias.");

    const res = await recursos(guildId);
    if (res && !res.channels.some((c) => c.id === s.channelId)) throw new HttpError(422, "Escolha um canal deste servidor.");
    const botao = validarBotao(s.botao, res ? res.emojis.map((e) => e.id) : null);
    const requisitos = validarRequisitos(s.requisitos, res ? res.roles.map((r) => r.id) : null);
    validarModelos(s.modelos, s.prize, s.ganhadores);

    const id = await enfileirarSorteio(guildId, session.user.id, {
      channelId: s.channelId,
      prize: s.prize,
      minutes: Math.max(1, Math.ceil(restante / 60_000)),
      modelos: { aberto: s.modelos.aberto, encerrado: s.modelos.encerrado, config: { requisitos, fim: Math.floor(fim / 1000), quantidade: s.ganhadores, botao } },
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
