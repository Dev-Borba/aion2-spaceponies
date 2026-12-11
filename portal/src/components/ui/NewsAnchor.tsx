import Link from "next/link";
import type { NewsItem } from "@/lib/types";

/** Notícia do portal abre aqui; notícia do site oficial abre lá, em nova aba. */
export function NewsAnchor({ item, className, children }: { item: NewsItem; className?: string; children: React.ReactNode }) {
  if (item.externalUrl)
    return (
      <a href={item.externalUrl} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  return (
    <Link href={`/news/${item.slug}`} className={className}>
      {children}
    </Link>
  );
}

/** Datas "AAAA-MM-DD" (portal) ou ISO completo (site oficial). */
export function newsDate(n: NewsItem, opts: Intl.DateTimeFormatOptions = {}) {
  const d = new Date(n.publishedAt.length === 10 ? n.publishedAt + "T12:00:00" : n.publishedAt);
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", ...opts });
}
