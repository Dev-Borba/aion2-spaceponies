"use client";

import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Wordmark } from "@/components/ui/Wordmark";
import { site } from "@/lib/site";

const cols = [
  {
    title: "MABEL",
    links: [
      ["/mabel", "Conheça a MABEL"],
      ["/commands", "Comandos"],
      ["/mabel#status", "Status"],
      ["/mabel#changelog", "Changelog"],
      ["/mabel#faq", "Perguntas frequentes"],
    ],
  },
  {
    title: "AION 2",
    links: [
      ["/aion2", "Visão geral"],
      ["/aion2/events", "Event Tracker"],
      ["/aion2/world-bosses", "World Bosses"],
      ["/aion2/database", "Database"],
      ["/aion2/tools", "Ferramentas"],
    ],
  },
  {
    title: "Comunidade",
    links: [
      ["/discord", "Módulos Discord"],
      ["/dashboard", "Dashboard"],
      ["/spaceponies", "SpacePonies"],
      ["/news", "Notícias"],
    ],
  },
] as const;

export function Footer() {
  const { t } = useLocale();
  return (
    <footer className="relative border-t border-tide/60 bg-abyss">
      <div className="ridge-line" />
      <div className="mx-auto grid max-w-[1440px] gap-12 px-5 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)] md:px-8">
        <div>
          <Link href="/" className="inline-block" aria-label="MABEL — início">
            <Wordmark className="text-4xl" />
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-fog">{t("mabel.subtitle")}</p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-dim">{t("mabel.desc")}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="hud-label mb-4">{c.title}</p>
            <ul className="space-y-2.5">
              {c.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-fog transition-colors hover:text-ember">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-tide/40">
        <p className="mx-auto max-w-[1440px] px-5 py-6 text-xs leading-relaxed text-dim md:px-8">
          © {new Date().getFullYear()} {site.community}. {t("footer.rights")}
        </p>
      </div>
    </footer>
  );
}
