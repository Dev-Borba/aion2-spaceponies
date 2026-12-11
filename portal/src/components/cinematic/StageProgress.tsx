"use client";

import type { RefObject } from "react";
import { cn } from "@/lib/cn";

/** `at` = posição (em unidades da timeline 0–10) onde cada etapa começa. */
export const STAGES = [
  { at: 0, label: "Entrada" },
  { at: 0.5, label: "Vídeo" },
  { at: 3.6, label: "MABEL" },
  { at: 5.8, label: "AION 2" },
  { at: 7.6, label: "Ferramentas" },
  { at: 9.6, label: "Portal" },
];

export function StageProgress({ stage, barRef, visible, label }: { stage: number; barRef: RefObject<HTMLSpanElement | null>; visible: boolean; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={STAGES.length}
      aria-valuenow={stage + 1}
      aria-valuetext={`${stage + 1}/${STAGES.length} — ${STAGES[stage]?.label}`}
      className={cn(
        "pointer-events-none fixed right-4 top-1/2 z-40 hidden -translate-y-1/2 items-stretch gap-3 transition-opacity duration-500 md:flex lg:right-8",
        visible ? "opacity-100" : "opacity-0",
      )}
    >
      <ol className="flex flex-col justify-between py-0.5 text-right">
        {STAGES.map((s, i) => (
          <li key={s.label} className={cn("font-mono text-[10px] uppercase tracking-[0.2em] transition-colors duration-300", i === stage ? "text-antenna" : i < stage ? "text-fog/70" : "text-dim/60")}>
            <span className="mr-2">{String(i + 1).padStart(2, "0")}</span>
            <span className={cn("inline-block transition-all duration-300", i === stage ? "max-w-32 opacity-100" : "max-w-0 overflow-hidden align-bottom opacity-0")}>{s.label}</span>
          </li>
        ))}
      </ol>
      <span className="relative block h-48 w-px bg-mist/15">
        <span ref={barRef} className="absolute inset-0 origin-top scale-y-0 bg-gradient-to-b from-lime to-antenna" />
      </span>
    </div>
  );
}
