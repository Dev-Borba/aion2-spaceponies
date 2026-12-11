import type { ServiceStatus } from "@/lib/data/status";
import { cn } from "@/lib/cn";

const stateStyle = {
  operational: ["bg-lime", "Operacional"],
  degraded: ["bg-antenna", "Instável"],
  down: ["bg-danger", "Fora do ar"],
  unknown: ["bg-dim", "Desconhecido"],
} as const;

export function ServiceStatusList({ items }: { items: ServiceStatus[] }) {
  return (
    <ul className="divide-y divide-tide/60 border-y border-tide/60">
      {items.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <p className="text-mist">{s.name}</p>
            <p className="text-xs text-dim">{s.detail}</p>
          </div>
          <span className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-fog">
            <span className={cn("h-2 w-2 rounded-full", stateStyle[s.state][0])} aria-hidden />
            {stateStyle[s.state][1]}
          </span>
        </li>
      ))}
    </ul>
  );
}
