"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Minus, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { demoMarkers, mapRegions, markerKindLabel, type MarkerKind } from "@/content/map";
import { cn } from "@/lib/cn";

const kinds = Object.keys(markerKindLabel) as MarkerKind[];
const kindColor: Record<MarkerKind | "custom", string> = { npc: "#34e3c4", boss: "#ff6b5e", recurso: "#a8dd5c", missao: "#f6d42a", poi: "#c044ee", custom: "#ffffff" };
type Custom = { id: string; name: string; x: number; y: number };
const KEY = "mabel_map_markers";

export default function InteractiveMap() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [enabled, setEnabled] = useState<Set<MarkerKind>>(new Set(kinds));
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [custom, setCustom] = useState<Custom[]>([]);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  useEffect(() => {
    try {
      setCustom(JSON.parse(localStorage.getItem(KEY) || "[]"));
    } catch {}
  }, []);
  const saveCustom = (list: Custom[]) => {
    setCustom(list);
    localStorage.setItem(KEY, JSON.stringify(list));
  };

  const visible = useMemo(() => {
    const nq = q.trim().toLowerCase();
    return demoMarkers.filter((m) => enabled.has(m.kind) && (!nq || m.name.toLowerCase().includes(nq)));
  }, [enabled, q]);

  const zoom = (factor: number, cx = 500, cy = 500) =>
    setView((v) => {
      const k = Math.min(6, Math.max(1, v.k * factor));
      const f = k / v.k;
      return { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f };
    });

  const toMap = (clientX: number, clientY: number) => {
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * 1000;
    const sy = ((clientY - r.top) / r.height) * 1000;
    return { sx, sy, mx: (sx - view.x) / view.k, my: (sy - view.y) / view.k };
  };

  // zoom com roda do mouse (não propaga para o Lenis)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sx, sy } = toMap(e.clientX, e.clientY);
      zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, sx, sy);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  });

  const focus = (x: number, y: number, id: string) => {
    setSelected(id);
    setView({ k: 3, x: 500 - x * 3, y: 500 - y * 3 });
  };

  const sel = [...demoMarkers, ...custom.map((c) => ({ ...c, kind: "custom" as const, region: "" }))].find((m) => m.id === selected);

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
      <aside className="space-y-6">
        <label className="relative block">
          <span className="sr-only">Pesquisar no mapa</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
          <input type="search" className="input pl-10" placeholder="Pesquisar marcador…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <fieldset>
          <legend className="hud-label mb-2">Categorias</legend>
          {kinds.map((k) => (
            <label key={k} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-fog">
              <input
                type="checkbox"
                checked={enabled.has(k)}
                onChange={() => setEnabled((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                className="h-4 w-4 accent-[#a8dd5c]"
              />
              <span className="h-2.5 w-2.5 rotate-45" style={{ background: kindColor[k] }} aria-hidden />
              {markerKindLabel[k]}
            </label>
          ))}
        </fieldset>
        <div>
          <p className="hud-label mb-2">Resultados</p>
          <ul className="max-h-64 space-y-0.5 overflow-y-auto" data-lenis-prevent>
            {visible.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => focus(m.x, m.y, m.id)} className={cn("min-h-9 w-full px-2 text-left text-sm", selected === m.id ? "bg-night text-ember" : "text-fog hover:text-mist")}>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="hud-label mb-2">Meus marcadores</p>
          <button type="button" onClick={() => setPlacing((p) => !p)} aria-pressed={placing} className={cn("btn w-full justify-center !min-h-10", placing ? "btn-primary" : "btn-ghost")}>
            <Crosshair className="h-4 w-4" aria-hidden /> {placing ? "Clique no mapa…" : "Adicionar marcador"}
          </button>
          <ul className="mt-2 space-y-0.5">
            {custom.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <button type="button" className="min-h-9 truncate text-left text-mist hover:text-ember" onClick={() => focus(c.x, c.y, c.id)}>{c.name}</button>
                <button type="button" aria-label={`Remover ${c.name}`} className="flex h-9 w-9 items-center justify-center text-dim hover:text-danger" onClick={() => saveCustom(custom.filter((x) => x.id !== c.id))}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-dim">Salvos apenas neste navegador.</p>
        </div>
      </aside>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox="0 0 1000 1000"
          role="img"
          aria-label="Mapa demonstrativo com regiões e marcadores"
          className={cn("aspect-square w-full touch-none select-none border border-tide bg-[#06191f]", placing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const r = svgRef.current!.getBoundingClientRect();
            const dx = ((e.clientX - d.x) / r.width) * 1000;
            const dy = ((e.clientY - d.y) / r.height) * 1000;
            if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
            if (d.moved && !placing) setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (placing && d && !d.moved) {
              const { mx, my } = toMap(e.clientX, e.clientY);
              const name = window.prompt("Nome do marcador", "Meu marcador")?.trim();
              if (name) saveCustom([...custom, { id: `c${Date.now()}`, name: name.slice(0, 60), x: Math.round(mx), y: Math.round(my) }]);
              setPlacing(false);
            }
          }}
        >
          <defs>
            <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
              <path d="M50 0H0V50" fill="none" stroke="#13434d" strokeWidth="0.6" />
            </pattern>
          </defs>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <rect width="1000" height="1000" fill="url(#grid)" />
            {mapRegions.map((r) => (
              <g key={r.id}>
                <path d={r.path} fill="#0c2f38" stroke="#f2b544" strokeOpacity="0.35" strokeWidth={1.5 / view.k} />
              </g>
            ))}
            {mapRegions.map((r) => {
              const pts = r.path.match(/\d+ \d+/g)!.map((p) => p.split(" ").map(Number));
              const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
              const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
              return (
                <text key={r.id + "l"} x={cx} y={cy} textAnchor="middle" fill="#5f8687" fontSize={16 / Math.sqrt(view.k)} fontFamily="var(--font-mono)" style={{ letterSpacing: "0.15em" }}>
                  {r.name.toUpperCase()}
                </text>
              );
            })}
            {visible.map((m) => (
              <g key={m.id} transform={`translate(${m.x} ${m.y}) scale(${1 / view.k})`} className="cursor-pointer" onClick={() => setSelected(m.id)}>
                <circle r={selected === m.id ? 16 : 0} fill="none" stroke={kindColor[m.kind]} strokeOpacity="0.6" />
                <rect x="-7" y="-7" width="14" height="14" transform="rotate(45)" fill={kindColor[m.kind]} stroke="#04141a" strokeWidth="2" />
              </g>
            ))}
            {custom.map((c) => (
              <g key={c.id} transform={`translate(${c.x} ${c.y}) scale(${1 / view.k})`} onClick={() => setSelected(c.id)} className="cursor-pointer">
                <circle r="7" fill="#fff" stroke="#04141a" strokeWidth="2" />
              </g>
            ))}
          </g>
          <text x="16" y="984" fill="#f2b544" fontSize="14" fontFamily="var(--font-mono)">MAPA DEMONSTRATIVO · COORDENADAS FICTÍCIAS</text>
        </svg>

        <div className="absolute right-3 top-3 flex flex-col gap-px bg-tide/60">
          <button type="button" aria-label="Aproximar" onClick={() => zoom(1.4)} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><Plus className="h-4 w-4" /></button>
          <button type="button" aria-label="Afastar" onClick={() => zoom(1 / 1.4)} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><Minus className="h-4 w-4" /></button>
          <button type="button" aria-label="Redefinir visão" onClick={() => setView({ x: 0, y: 0, k: 1 })} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><RotateCcw className="h-4 w-4" /></button>
        </div>

        {sel && (
          <div className="frame absolute bottom-3 left-3 max-w-xs p-4 text-sm">
            <p className="hud-label">{sel.kind === "custom" ? "Meu marcador" : markerKindLabel[sel.kind]}</p>
            <p className="mt-1 text-mist">{sel.name}</p>
            <p className="mt-1 font-mono text-xs text-dim">x {sel.x} · y {sel.y}</p>
          </div>
        )}
      </div>
    </div>
  );
}
