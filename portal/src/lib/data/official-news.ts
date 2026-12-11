import "server-only";
import { z } from "zod";
import { news as portalNews } from "@/content/news";
import type { NewsItem, NewsKind } from "@/lib/types";

/**
 * Notícias do site oficial de AION 2 (Global, em inglês).
 *
 * Origem: a mesma API pública que monta as listas de https://aion2.plaync.com/en-us/board/notice/list
 * e /board/update/list. Ela NÃO é documentada pela NC: pode mudar sem aviso. Por isso:
 *  • tudo é validado com zod e qualquer falha vira lista vazia (o portal continua no ar);
 *  • guardamos só título, data, resumo curto da própria NC e o link — o texto completo fica no site oficial;
 *  • a busca roda no servidor, com cache de 30 minutos (no máximo ~2 requisições por janela).
 */

const API = "https://api-global-community.plaync.com/aion2_global/board";
const REVALIDATE_SECONDS = 1800;
const PAGE_SIZE = 18;

export const officialNewsSource = { label: "AION 2 — site oficial (NC)", url: "https://aion2.plaync.com/en-us/board/notice/list" } as const;

const boards = [
  { alias: "notice_en", kind: "oficial" as NewsKind, view: "https://aion2.plaync.com/en-us/board/notice/view?articleId=" },
  { alias: "update_en", kind: "atualizacao" as NewsKind, view: "https://aion2.plaync.com/en-us/board/update/view?articleId=" },
] as const;

const articleSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{16,32}$/i),
  title: z.string().min(1).max(300),
  summary: z.string().nullish(),
  timestamps: z.object({ postedAt: z.string() }),
});
const listSchema = z.object({ contentList: z.array(z.unknown()) });

/** Avisos diários de contas punidas: úteis só dentro do jogo, poluem o feed. */
const HIDDEN = /^account restrictions\b/i;

function decodeEntities(s: string) {
  return s
    .replace(/&[a-z#0-9]*$/i, "") // a NC corta o resumo no meio de entidades ("&am")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/<[^>]*>/g, " ")
    .replace(/[​-‍﻿]/g, "")
    .replace(/([.!?])(?=[A-Z])/g, "$1 ") // frases coladas quando a NC remove as quebras de linha
    .replace(/\s+/g, " ")
    .trim();
}

function kindFromTitle(title: string, fallback: NewsKind): NewsKind {
  const t = title.toLowerCase();
  if (/maintenance/.test(t)) return "manutencao";
  if (/patch notes|client patch|hotfix/.test(t)) return "patch";
  if (/balanc/.test(t)) return "balanceamento";
  if (/event|giveaway|contest|winner|twitch drops/.test(t)) return "evento";
  return fallback;
}

async function fetchBoard(board: (typeof boards)[number]): Promise<NewsItem[]> {
  const url = `${API}/${board.alias}/article/search/moreArticle?isVote=true&moreSize=${PAGE_SIZE}&moreDirection=BEFORE&previousArticleId=0`;
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "MABEL-Portal/1.0 (SpacePonies community portal)" },
    next: { revalidate: REVALIDATE_SECONDS, tags: ["official-news"] },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`${board.alias}: HTTP ${res.status}`);
  const { contentList } = listSchema.parse(await res.json());
  const out: NewsItem[] = [];
  for (const raw of contentList) {
    const a = articleSchema.safeParse(raw);
    if (!a.success || HIDDEN.test(a.data.title)) continue;
    const posted = new Date(a.data.timestamps.postedAt);
    if (Number.isNaN(posted.getTime())) continue;
    let summary = decodeEntities(a.data.summary ?? "");
    if (summary.length < 25) summary = ""; // resumos vazios ou de rascunho ("xx")
    out.push({
      slug: `nc-${a.data.id}`,
      title: decodeEntities(a.data.title),
      kind: kindFromTitle(a.data.title, board.kind),
      publishedAt: posted.toISOString(),
      summary: summary.length > 160 ? summary.slice(0, 157).trimEnd() + "…" : summary,
      body: [],
      source: { label: officialNewsSource.label, url: board.view + a.data.id },
      externalUrl: board.view + a.data.id,
      language: "en",
      demo: false,
    });
  }
  return out;
}

export type OfficialNewsResult = { items: NewsItem[]; fetchedAt: string; error?: string };

export async function getOfficialNews(): Promise<OfficialNewsResult> {
  const results = await Promise.allSettled(boards.map(fetchBoard));
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const errors = results.flatMap((r) => (r.status === "rejected" ? [String(r.reason instanceof Error ? r.reason.message : r.reason)] : []));
  // O mesmo artigo pode aparecer nos dois quadros.
  const unique = [...new Map(items.map((n) => [n.slug, n])).values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { items: unique, fetchedAt: new Date().toISOString(), error: errors.length ? errors.join("; ") : undefined };
}

/** Notícias do site oficial + notícias do próprio portal, mais recentes primeiro. */
export async function getAllNews() {
  const official = await getOfficialNews();
  const items = [...official.items, ...portalNews].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { items, official };
}
