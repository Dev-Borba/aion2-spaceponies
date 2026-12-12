"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, ImagePlus, Loader2, Minus, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { MAP_LIMITS, markerKindLabel, markerKinds, type MapMarker, type MapRegion, type MapViewer, type MarkerKind } from "@/content/map";
import { cn } from "@/lib/cn";

/**
 * Mapa da comunidade, aberto: o mapa de cada região tirado do jogo (staff do site) e pontos marcados por quem entrar com o Discord.
 * Coordenadas dos pontos vão de 0 a 1 sobre o print.
 */

const kindColor: Record<MarkerKind, string> = { npc: "#34e3c4", boss: "#ff6b5e", recurso: "#a8dd5c", missao: "#f6d42a", poi: "#c044ee" };
type Draft = { id?: string; x: number; y: number; kind: MarkerKind; name: string; note: string };
type View = { x: number; y: number; k: number };

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Algo deu errado. Tente de novo.");
  return data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const quando = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export default function InteractiveMap() {
  const [regions, setRegions] = useState<MapRegion[] | null>(null);
  const [viewer, setViewer] = useState<MapViewer>({ loggedIn: false, member: false, staff: false });
  const [regionId, setRegionId] = useState<string | null>(null);
  const [markers, setMarkers] = useState<MapMarker[]>([]);
  const [loadingMarkers, setLoadingMarkers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Set<MarkerKind>>(new Set(markerKinds));
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const region = regions?.find((r) => r.id === regionId) ?? null;
  const W = region?.width ?? 1000;
  const H = region?.height ?? 1000;
  // Unidades do print por pixel da tela: os pontos ficam do mesmo tamanho em qualquer print e zoom.
  const [larguraTela, setLarguraTela] = useState(1000);
  const u = W / Math.max(1, larguraTela);

  /* ── carregar ── */
  const carregarRegioes = useCallback(async (escolher?: string) => {
    try {
      const d = await pedir<{ regions: MapRegion[]; viewer: MapViewer }>("/api/map");
      setRegions(d.regions);
      setViewer(d.viewer);
      const daUrl = new URLSearchParams(window.location.search).get("regiao");
      setRegionId((atual) => {
        const quer = escolher ?? atual ?? daUrl;
        return d.regions.some((r) => r.id === quer) ? quer! : (d.regions[0]?.id ?? null);
      });
    } catch (e) {
      setError((e as Error).message);
      setRegions([]);
    }
  }, []);
  useEffect(() => {
    carregarRegioes();
  }, [carregarRegioes]);

  useEffect(() => {
    setSelected(null);
    setDraft(null);
    setPlacing(false);
    setView({ x: 0, y: 0, k: 1 });
    if (!regionId) {
      setMarkers([]);
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("regiao", regionId);
    window.history.replaceState(null, "", url);
    let vivo = true;
    setLoadingMarkers(true);
    pedir<{ markers: MapMarker[] }>(`/api/map/regions/${regionId}/markers`)
      .then((d) => vivo && setMarkers(d.markers))
      .catch((e) => vivo && setError((e as Error).message))
      .finally(() => vivo && setLoadingMarkers(false));
    return () => {
      vivo = false;
    };
  }, [regionId]);

  const visible = useMemo(() => {
    const nq = q.trim().toLowerCase();
    return markers.filter((m) => enabled.has(m.kind) && (!nq || m.name.toLowerCase().includes(nq) || m.note.toLowerCase().includes(nq)));
  }, [markers, enabled, q]);
  const counts = useMemo(() => Object.fromEntries(markerKinds.map((k) => [k, markers.filter((m) => m.kind === k).length])), [markers]);

  /* ── zoom e arrasto ── */
  const zoom = useCallback(
    (factor: number, cx = W / 2, cy = H / 2) =>
      setView((v) => {
        const k = Math.min(8, Math.max(1, v.k * factor));
        const f = k / v.k;
        return { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f };
      }),
    [W, H],
  );
  const toMap = useCallback(
    (clientX: number, clientY: number) => {
      const r = svgRef.current!.getBoundingClientRect();
      const sx = ((clientX - r.left) / r.width) * W;
      const sy = ((clientY - r.top) / r.height) * H;
      return { sx, sy, mx: (sx - view.x) / view.k, my: (sy - view.y) / view.k };
    },
    [W, H, view],
  );
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([e]) => setLarguraTela(e.contentRect.width || 1000));
    ro.observe(svg);
    return () => ro.disconnect();
  }, [region?.id]);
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
  }, [toMap, zoom]);

  const focus = (m: MapMarker) => {
    setSelected(m.id);
    setDraft(null);
    setView({ k: 3, x: W / 2 - m.x * W * 3, y: H / 2 - m.y * H * 3 });
  };

  /* ── pontos ── */
  const salvarPonto = async () => {
    if (!draft || !regionId) return;
    setSaving(true);
    setError(null);
    try {
      const body = { kind: draft.kind, name: draft.name, note: draft.note, x: draft.x, y: draft.y };
      if (draft.id) {
        const { marker } = await pedir<{ marker: MapMarker }>(`/api/map/markers/${draft.id}`, json("PATCH", body));
        setMarkers((l) => l.map((m) => (m.id === marker.id ? { ...marker, mine: m.mine } : m)));
        setSelected(marker.id);
      } else {
        const { marker } = await pedir<{ marker: MapMarker }>(`/api/map/regions/${regionId}/markers`, json("POST", body));
        setMarkers((l) => [...l, marker]);
        setSelected(marker.id);
        setRegions((rs) => rs?.map((r) => (r.id === regionId ? { ...r, markers: r.markers + 1 } : r)) ?? rs);
      }
      setDraft(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const apagarPonto = async (m: MapMarker) => {
    if (!window.confirm(`Apagar o ponto "${m.name}"?`)) return;
    setError(null);
    try {
      await pedir(`/api/map/markers/${m.id}`, { method: "DELETE" });
      setMarkers((l) => l.filter((x) => x.id !== m.id));
      setSelected(null);
      setRegions((rs) => rs?.map((r) => (r.id === m.regionId ? { ...r, markers: Math.max(0, r.markers - 1) } : r)) ?? rs);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const sel = markers.find((m) => m.id === selected) ?? null;
  const podeMexer = (m: MapMarker) => m.mine || viewer.staff;

  if (regions === null)
    return <div className="aspect-[4/3] w-full animate-pulse border border-tide bg-night/50" aria-label="Carregando mapa" />;

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
      <aside className="order-2 space-y-6 lg:order-1">
        {regions.length > 0 && (
          <div>
            <p className="hud-label mb-2">Regiões</p>
            <ul className="space-y-0.5">
              {regions.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-pressed={r.id === regionId}
                    onClick={() => setRegionId(r.id)}
                    className={cn("flex min-h-10 w-full items-center justify-between gap-2 px-2 text-left text-sm", r.id === regionId ? "bg-night text-ember" : "text-fog hover:text-mist")}
                  >
                    <span className="truncate">{r.name}</span>
                    <span className="font-mono text-xs tabular-nums text-dim">{r.markers}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {region && (
          <>
            <label className="relative block">
              <span className="sr-only">Pesquisar no mapa</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" aria-hidden />
              <input type="search" className="input pl-10" placeholder="Pesquisar ponto…" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <fieldset>
              <legend className="hud-label mb-2">Categorias</legend>
              {markerKinds.map((k) => (
                <label key={k} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-fog">
                  <input
                    type="checkbox"
                    checked={enabled.has(k)}
                    onChange={() =>
                      setEnabled((s) => {
                        const n = new Set(s);
                        if (n.has(k)) n.delete(k);
                        else n.add(k);
                        return n;
                      })
                    }
                    className="h-4 w-4 accent-[#a8dd5c]"
                  />
                  <span className="h-2.5 w-2.5 rotate-45" style={{ background: kindColor[k] }} aria-hidden />
                  <span className="flex-1">{markerKindLabel[k]}</span>
                  <span className="font-mono text-xs tabular-nums text-dim">{counts[k]}</span>
                </label>
              ))}
            </fieldset>
            <div>
              <p className="hud-label mb-2">Pontos {loadingMarkers && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" aria-label="carregando" />}</p>
              {visible.length === 0 ? (
                <p className="text-sm text-dim">{markers.length ? "Nenhum ponto com esses filtros." : "Ninguém marcou nada nesta região ainda."}</p>
              ) : (
                <ul className="max-h-64 space-y-0.5 overflow-y-auto" data-lenis-prevent>
                  {visible.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => focus(m)} className={cn("flex min-h-9 w-full items-center gap-2 px-2 text-left text-sm", selected === m.id ? "bg-night text-ember" : "text-fog hover:text-mist")}>
                        <span className="h-2 w-2 shrink-0 rotate-45" style={{ background: kindColor[m.kind] }} aria-hidden />
                        <span className="truncate">{m.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              {viewer.member ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacing((p) => !p);
                      setSelected(null);
                      if (draft && !draft.id) setDraft(null);
                    }}
                    aria-pressed={placing}
                    className={cn("btn w-full justify-center !min-h-10", placing ? "btn-primary" : "btn-ghost")}
                  >
                    <Crosshair className="h-4 w-4" aria-hidden /> {placing ? "Clique no mapa…" : draft?.id ? "Escolher outro lugar" : "Marcar um ponto"}
                  </button>
                  <p className="mt-2 text-xs text-dim">Todo mundo vê os pontos. A staff pode editar ou apagar qualquer um.</p>
                </>
              ) : viewer.loggedIn ? (
                <p className="text-xs text-dim">Sua conta não pode marcar pontos.</p>
              ) : (
                <Link href="/login" className="btn btn-ghost w-full justify-center !min-h-10">Entrar com o Discord para marcar</Link>
              )}
            </div>
          </>
        )}

        {viewer.staff && <RegionsAdmin regions={regions} current={region} onChange={carregarRegioes} onError={setError} />}
      </aside>

      <div className="relative order-1 min-w-0 self-start lg:order-2">
        {error && (
          <p role="alert" className="mb-3 flex items-start justify-between gap-3 rounded border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-mist">
            {error}
            <button type="button" aria-label="Fechar aviso" onClick={() => setError(null)} className="text-dim hover:text-mist"><X className="h-4 w-4" /></button>
          </p>
        )}

        {!region ? (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center border border-dashed border-tide p-8 text-center">
            <p className="font-display text-2xl text-mist">O mapa ainda não tem regiões.</p>
            <p className="mt-3 max-w-md text-fog">
              {viewer.staff ? "Suba o primeiro print do mapa do jogo no painel ao lado." : "O mapa das regiões ainda vai ser colocado. Depois disso, qualquer pessoa que entrar com o Discord pode marcar pontos."}
            </p>
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Mapa de ${region.name} com ${visible.length} pontos`}
              style={{ aspectRatio: `${W} / ${H}` }}
              className={cn("max-h-[80vh] w-full touch-none select-none border border-tide bg-[#06191f]", placing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")}
              onPointerDown={(e) => {
                (e.target as Element).setPointerCapture?.(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const r = svgRef.current!.getBoundingClientRect();
                const dx = ((e.clientX - d.x) / r.width) * W;
                const dy = ((e.clientY - d.y) / r.height) * H;
                if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) d.moved = true;
                if (d.moved) setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
              }}
              onPointerUp={(e) => {
                const d = drag.current;
                drag.current = null;
                if (!d || d.moved) return;
                if (placing) {
                  const { mx, my } = toMap(e.clientX, e.clientY);
                  const x = Math.min(1, Math.max(0, mx / W));
                  const y = Math.min(1, Math.max(0, my / H));
                  setDraft((dr) => (dr ? { ...dr, x, y } : { x, y, kind: "poi", name: "", note: "" }));
                  setPlacing(false);
                } else if ((e.target as Element).tagName === "image") setSelected(null);
              }}
            >
              <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                <image href={`/api/map/regions/${region.id}/image?v=${region.version}`} width={W} height={H} preserveAspectRatio="none" />
                {visible.map((m) => (
                  <g
                    key={m.id}
                    transform={`translate(${m.x * W} ${m.y * H}) scale(${u / view.k})`}
                    className="cursor-pointer"
                    onPointerUp={(e) => {
                      if (placing || drag.current?.moved) return;
                      e.stopPropagation();
                      drag.current = null;
                      setSelected(m.id);
                      setDraft(null);
                    }}
                  >
                    <title>{m.name}</title>
                    <circle r={selected === m.id ? 16 : 0} fill="none" stroke={kindColor[m.kind]} strokeWidth="2" strokeOpacity="0.8" />
                    <rect x="-7" y="-7" width="14" height="14" transform="rotate(45)" fill={kindColor[m.kind]} stroke="#04141a" strokeWidth="2" />
                  </g>
                ))}
                {draft && (
                  <g transform={`translate(${draft.x * W} ${draft.y * H}) scale(${u / view.k})`} pointerEvents="none">
                    <circle r="10" fill="#fff" stroke="#04141a" strokeWidth="3" />
                    <circle r="18" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="2" />
                  </g>
                )}
              </g>
            </svg>

            <div className="absolute right-3 top-3 flex flex-col gap-px bg-tide/60">
              <button type="button" aria-label="Aproximar" onClick={() => zoom(1.4)} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><Plus className="h-4 w-4" /></button>
              <button type="button" aria-label="Afastar" onClick={() => zoom(1 / 1.4)} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><Minus className="h-4 w-4" /></button>
              <button type="button" aria-label="Redefinir visão" onClick={() => setView({ x: 0, y: 0, k: 1 })} className="flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna"><RotateCcw className="h-4 w-4" /></button>
              {viewer.member && (
                <button
                  type="button"
                  aria-label={placing ? "Cancelar: não marcar ponto" : "Marcar um ponto"}
                  aria-pressed={placing}
                  onClick={() => {
                    setPlacing((p) => !p);
                    setSelected(null);
                    if (draft && !draft.id) setDraft(null);
                  }}
                  className={cn("flex h-10 w-10 items-center justify-center", placing ? "bg-lime text-night" : "bg-abyss text-mist hover:text-antenna")}
                >
                  <Crosshair className="h-4 w-4" />
                </button>
              )}
            </div>
            {placing && <p className="pointer-events-none absolute left-3 top-3 bg-abyss/90 px-3 py-2 text-xs text-mist">Toque no mapa onde fica o ponto</p>}

            {sel && !draft && (
              <div className="frame mt-3 w-full sm:absolute sm:bottom-3 sm:left-3 sm:mt-0 sm:w-[min(22rem,calc(100%-1.5rem))] p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="hud-label" style={{ color: kindColor[sel.kind] }}>{markerKindLabel[sel.kind]}</p>
                  <button type="button" aria-label="Fechar" onClick={() => setSelected(null)} className="text-dim hover:text-mist"><X className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-base text-mist">{sel.name}</p>
                {sel.note && <p className="mt-2 whitespace-pre-line text-fog">{sel.note}</p>}
                <p className="mt-2 text-xs text-dim">Marcado em {quando(sel.createdAt)}{sel.mine && " · por você"}</p>
                {podeMexer(sel) && (
                  <div className="mt-3 flex gap-1 border-t border-tide/60 pt-3">
                    <button type="button" onClick={() => setDraft({ id: sel.id, x: sel.x, y: sel.y, kind: sel.kind, name: sel.name, note: sel.note })} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-fog hover:bg-night hover:text-mist">
                      <Pencil className="h-4 w-4" aria-hidden /> Editar
                    </button>
                    <button type="button" onClick={() => apagarPonto(sel)} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-fog hover:bg-night hover:text-danger">
                      <Trash2 className="h-4 w-4" aria-hidden /> Apagar
                    </button>
                  </div>
                )}
              </div>
            )}

            {draft && (
              <form
                className="frame mt-3 w-full sm:absolute sm:bottom-3 sm:left-3 sm:mt-0 sm:w-[min(22rem,calc(100%-1.5rem))] space-y-3 p-4 text-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  salvarPonto();
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="hud-label">{draft.id ? "Editar ponto" : "Novo ponto"}</p>
                  <button type="button" aria-label="Cancelar" onClick={() => { setDraft(null); setPlacing(false); }} className="text-dim hover:text-mist"><X className="h-4 w-4" /></button>
                </div>
                <label className="block">
                  <span className="mb-1 block text-xs text-dim">Categoria</span>
                  <select className="input" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as MarkerKind })}>
                    {markerKinds.map((k) => <option key={k} value={k}>{markerKindLabel[k]}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-dim">Nome</span>
                  <input className="input" required autoFocus minLength={MAP_LIMITS.markerName.min} maxLength={MAP_LIMITS.markerName.max} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Como aparece no jogo" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-dim">Anotação (opcional)</span>
                  <textarea className="input min-h-20" maxLength={MAP_LIMITS.markerNote} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Horário, dica, o que dropa…" />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="submit" disabled={saving} className="btn btn-primary !min-h-10">
                    {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar
                  </button>
                  <button type="button" onClick={() => setPlacing(true)} className="btn btn-ghost !min-h-10">
                    <Crosshair className="h-4 w-4" aria-hidden /> {placing ? "Clique no mapa…" : "Mudar lugar"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Painel da staff: subir, renomear, trocar o print e apagar regiões. */
function RegionsAdmin({ regions, current, onChange, onError }: { regions: MapRegion[]; current: MapRegion | null; onChange: (escolher?: string) => Promise<void>; onError: (m: string | null) => void }) {
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const trocaRef = useRef<HTMLInputElement>(null);

  useEffect(() => setRename(current?.name ?? ""), [current?.id, current?.name]);

  const enviar = async (url: string, method: string, form: FormData, escolher?: (r: MapRegion) => string) => {
    setBusy(true);
    onError(null);
    try {
      const d = await pedir<{ region?: MapRegion }>(url, { method, body: form });
      await onChange(d?.region && escolher ? escolher(d.region) : undefined);
      return true;
    } catch (e) {
      onError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const grande = (f: File | null) => {
    if (f && f.size > MAP_LIMITS.uploadBytes) {
      onError("Print grande demais (máximo 15 MB).");
      return true;
    }
    return false;
  };

  return (
    <details className="border border-tide/60 p-4" open={regions.length === 0}>
      <summary className="hud-label cursor-pointer">Staff do site · regiões do mapa</summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file || grande(file)) return;
          const f = new FormData();
          f.set("name", name);
          f.set("image", file);
          if (await enviar("/api/map/regions", "POST", f, (r) => r.id)) {
            setName("");
            setFile(null);
            if (fileRef.current) fileRef.current.value = "";
          }
        }}
      >
        <p className="text-xs text-dim">Print do mapa da região, tirado do jogo (PNG, JPG ou WEBP, até 15 MB).</p>
        <input className="input" required minLength={MAP_LIMITS.regionName.min} maxLength={MAP_LIMITS.regionName.max} placeholder="Nome da região" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome da região" />
        <input ref={fileRef} type="file" required accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs text-fog file:mr-3 file:rounded file:border-0 file:bg-night file:px-3 file:py-2 file:text-mist" aria-label="Print da região" />
        <button type="submit" disabled={busy || regions.length >= MAP_LIMITS.regions} className="btn btn-primary w-full justify-center !min-h-10">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />} Adicionar região
        </button>
      </form>

      {current && (
        <div className="mt-5 space-y-3 border-t border-tide/60 pt-4">
          <p className="text-xs text-dim">Região aberta: <span className="text-mist">{current.name}</span></p>
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (rename.trim() === current.name) return;
              const f = new FormData();
              f.set("name", rename);
              await enviar(`/api/map/regions/${current.id}`, "PATCH", f);
            }}
          >
            <input className="input" aria-label="Novo nome da região" minLength={MAP_LIMITS.regionName.min} maxLength={MAP_LIMITS.regionName.max} value={rename} onChange={(e) => setRename(e.target.value)} />
            <button type="submit" disabled={busy} className="btn btn-ghost !min-h-10">Renomear</button>
          </form>
          <input
            ref={trocaRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (e) => {
              const f0 = e.target.files?.[0] ?? null;
              e.target.value = "";
              if (!f0 || grande(f0)) return;
              const f = new FormData();
              f.set("image", f0);
              await enviar(`/api/map/regions/${current.id}`, "PATCH", f);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => trocaRef.current?.click()} className="btn btn-ghost !min-h-10">
              <ImagePlus className="h-4 w-4" aria-hidden /> Trocar print
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Apagar a região "${current.name}" e os ${current.markers} pontos dela? Não dá para desfazer.`)) return;
                setBusy(true);
                onError(null);
                try {
                  await pedir(`/api/map/regions/${current.id}`, { method: "DELETE" });
                  await onChange("");
                } catch (e) {
                  onError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
              className="btn btn-ghost !min-h-10 hover:text-danger"
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Apagar região
            </button>
          </div>
          <p className="text-xs text-dim">Ao trocar o print, os pontos ficam no mesmo lugar relativo. Use um print do mesmo enquadramento.</p>
        </div>
      )}
    </details>
  );
}
