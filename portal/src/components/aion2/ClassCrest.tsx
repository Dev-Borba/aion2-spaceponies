import Image from "next/image";
import type { Aion2Class } from "@/lib/types";
import { cn } from "@/lib/cn";

/**
 * Emblema oficial da classe (arte da NCSOFT, servida localmente em /public/media/classes).
 * Origem: página "About the Game" do site oficial de AION 2 — arquivos emblem-1…8, na ordem das abas de classe.
 */
export function ClassCrest({ c, className }: { c: Pick<Aion2Class, "slug" | "accent">; className?: string }) {
  return (
    <span className={cn("relative inline-flex aspect-[90/94] items-center justify-center", className)} aria-hidden>
      <span className="absolute inset-[14%] rounded-full opacity-30 blur-xl" style={{ background: c.accent }} />
      <Image src={`/media/classes/${c.slug}.webp`} alt="" width={90} height={94} className="relative h-full w-full object-contain" />
    </span>
  );
}
