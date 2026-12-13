import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { chave } from "@/lib/aion2/fabricacao";
import { apagarIcone, ICONE_MAX_BYTES, lerIcone, salvarIcone } from "@/lib/data/icones";
import { requireReceitasStaff } from "@/lib/data/receitas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ chave: string }> };

async function lerChave(ctx: Ctx) {
  const bruto = (await ctx.params).chave;
  let nome = bruto;
  try {
    nome = decodeURIComponent(bruto);
  } catch {
    /* já veio decodificado */
  }
  const k = chave(nome).slice(0, 120);
  if (k.length < 2) throw new HttpError(404, "Ícone não encontrado.");
  return k;
}

/** O ícone (webp). A URL leva ?v=, então pode ficar em cache. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const i = await lerIcone(await lerChave(ctx));
    if (!i) return new NextResponse("Não encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new NextResponse(new Uint8Array(i.imagem), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff: troca o ícone do item. Corpo = a imagem; ?nome= o nome do item como aparece nas receitas. */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    const staff = await requireReceitasStaff();
    const k = await lerChave(ctx);
    const nome = new URL(req.url).searchParams.get("nome") ?? "";
    if (chave(nome) !== k) throw new HttpError(400, "Nome do item não confere.");
    if (Number(req.headers.get("content-length") ?? 0) > ICONE_MAX_BYTES) throw new HttpError(413, "Imagem grande demais (máximo 2 MB).");
    const bruto = Buffer.from(await req.arrayBuffer());
    return NextResponse.json({ url: await salvarIcone(nome, bruto, staff.userId) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff: tira o ícone enviado (volta ao oficial, se houver). */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    assertSameOrigin(req);
    await requireReceitasStaff();
    await apagarIcone(await lerChave(ctx));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
