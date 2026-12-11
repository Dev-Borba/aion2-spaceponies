"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const items = [
  ["/aion2", "Visão geral"],
  ["/aion2/events", "Eventos"],
  ["/aion2/world-bosses", "World Bosses"],
  ["/aion2/personagens", "Personagens"],
  ["/aion2/classes", "Classes"],
  ["/aion2/database", "Database"],
  ["/aion2/map", "Mapa"],
  ["/aion2/guides", "Guias"],
  ["/aion2/tools", "Ferramentas"],
] as const;

/** Sub-navegação do hub AION 2 — identidade própria (régua dourada, marcadores rúnicos). */
export function Aion2Nav() {
  const pathname = usePathname();
  return (
    <nav aria-label="AION 2" className="sticky top-[var(--nav-h)] z-30 border-b border-gold/20 bg-abyss/92 backdrop-blur-md">
      <ul className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-5 md:px-8" data-lenis-prevent>
        {items.map(([href, label]) => {
          const active = href === "/aion2" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-12 items-center gap-2 px-3 text-sm transition-colors",
                  active ? "text-ember after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-gold" : "text-fog hover:text-mist",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rotate-45", active ? "bg-gold" : "bg-tide")} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
