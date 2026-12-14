import type { MetadataRoute } from "next";
import { site } from "@/lib/site";
import { news } from "@/content/news";
import { guides } from "@/content/guides";
import { allClassPages } from "@/content/classes";
import { dbEntries } from "@/content/database";
import { worldBosses } from "@/content/bosses";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = ["", "/mabel", "/aion2", "/aion2/events", "/aion2/world-bosses", "/aion2/personagens", "/aion2/classes", "/aion2/database", "/aion2/map", "/aion2/guides", "/aion2/tools", "/news", "/discord", "/commands", "/spaceponies", "/spaceponies/legiao", "/termos", "/privacidade"];
  const dynamicRoutes = [
    ...news.filter((n) => !n.demo).map((n) => `/news/${n.slug}`),
    ...guides.map((g) => `/aion2/guides/${g.slug}`),
    ...allClassPages().filter((c) => !c.demo).map((c) => `/aion2/classes/${c.slug}`),
    ...dbEntries.filter((e) => !e.demo).map((e) => `/aion2/database/${e.slug}`),
    ...worldBosses.filter((b) => !b.demo).map((b) => `/aion2/world-bosses/${b.slug}`),
  ];
  return [...staticRoutes, ...dynamicRoutes].map((p) => ({ url: `${site.url}${p}`, lastModified: new Date() }));
}
