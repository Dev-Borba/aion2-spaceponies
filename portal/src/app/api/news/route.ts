import { NextResponse } from "next/server";
import { getOfficialNews } from "@/lib/data/official-news";

export const revalidate = 1800;

/** Notícias oficiais já normalizadas (título, tipo, data, resumo, link) — pensado para o bot da MABEL. */
export async function GET() {
  const { items, fetchedAt, error } = await getOfficialNews();
  return NextResponse.json({
    source: "aion2.plaync.com",
    fetchedAt,
    ok: !error,
    items: items.map(({ slug, title, kind, publishedAt, summary, externalUrl }) => ({ id: slug, title, kind, publishedAt, summary, url: externalUrl })),
  });
}
