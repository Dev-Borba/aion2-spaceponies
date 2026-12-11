import type { Availability } from "@/lib/types";
import { availabilityLabel } from "@/content/features";
import { cn } from "@/lib/cn";

const styles: Record<Availability, string> = {
  available: "text-lime border-lime/40",
  beta: "text-aurora border-aurora/40",
  planned: "text-fog border-fog/30",
  demo: "text-gold border-gold/40",
  "awaiting-data": "text-ember/80 border-ember/30",
};

export function StatusBadge({ status, className }: { status: Availability; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em]", styles[status], className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full bg-current", status === "available" && "animate-[pulse-dot_2s_ease-in-out_infinite]")} aria-hidden />
      {availabilityLabel[status]}
    </span>
  );
}

export function DemoNotice({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="note" className={cn("flex gap-3 border-l-2 border-gold bg-gold/5 px-4 py-3 text-sm text-ember/90", className)}>
      <span className="hud-label shrink-0 !text-gold">Aviso</span>
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}
