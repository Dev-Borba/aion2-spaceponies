"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  Crosshair,
  Gem,
  ImagePlus,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  ShoppingBag,
  Skull,
  Sparkles,
  Trash2,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { MAP_LIMITS, markerKindColor, markerKindLabel, markerKinds, type MapMarker, type MapRegion, type MapViewer, type MarkerKind } from "@/content/map";
import { cn } from "@/lib/cn";

/**
 * Mapa da comunidade, aberto: o mapa de cada região tirado do jogo (staff do site) e pontos marcados
 * por quem entrar com o Discord. Coordenadas dos pontos vão de 0 a 1 sobre a imagem.
 * "Já peguei" fica salvo só no navegador de cada pessoa.
 */

const KIND_ICON: Record<MarkerKind, LucideIcon> = {
  boss: Skull,
  npc: User,
  vendedor: ShoppingBag,
  missao: ScrollText,
  recurso: Gem,
  cubo: Box,
  portal: Sparkles,
  poi: MapPin,
};
const PEGUEI_KEY = "mabel_mapa_peguei";
const MAX_ZOOM = 12;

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

function KindIcon({ kind, className }: { kind: MarkerKind; className?: string }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full", className)} style={{ background: markerKindColor[kind] }} aria-hidden>
      <Icon className="h-3 w-3 text-[#04141a]" strokeWidth={2.5} />
    </span>
  );
}

export default function InteractiveMap() {
  const [regions, setRegions] = useState<MapRegion[] | null>(null);
  const [viewer, setViewer] = useState<MapViewer>({ loggedIn: false, member: false, staff: false });
  const [regionId, setRegionId] = useState<string | null>(null);
  const [markers, setMarkers] = useState<MapMarker[]>([]);
  const [loadingMarkers, setLoadingMarkers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Set<MarkerKind>>(new Set(markerKinds));
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [painel, setPainel] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);
  const [peguei, setPeguei] = useState<Set<string>>(new Set());
  const [esconderPegos, setEsconderPegos] = useState(false);
  const [larguraTela, setLarguraTela] = useState(1000);
  const [altaDef, setAltaDef] = useState(false);
  const raizRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pontoDaUrl = useRef<string | null>(null);
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ dist: number; k: number; vx: number; vy: number; cx: number; cy: number } | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const region = regions?.find((r) => r.id === regionId) ?? null;
  const W = region?.width ?? 1000;
  const H = region?.height ?? 1000;
  // Unidades da imagem por pixel da tela: os pontos ficam do mesmo tamanho em qualquer imagem e zoom.
  const u = W / Math.max(1, larguraTela);
  const larguraLeve = region?.hasPreview ? Math.round((W * MAP_LIMITS.previewSide) / Math.max(W, H)) : W;

  /* ── carregar ── */
  useEffect(() => {
    try {
      setPeguei(new Set(JSON.parse(localStorage.getItem(PEGUEI_KEY) || "[]")));
    } catch {}
    pontoDaUrl.current = new URLSearchParams(window.location.search).get("ponto");
    const sair = () => setTelaCheia(document.fullscreenElement === raizRef.current);
    document.addEventListener("fullscreenchange", sair);
    return () => document.removeEventListener("fullscreenchange", sair);
  }, []);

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

  const focarEm = useCallback((m: MapMarker, k = 3) => {
    setSelected(m.id);
    setDraft(null);
    // O ponto fica no terço de cima: o cartão do ponto abre embaixo, à esquerda, sem cobrir.
    setView({ k, x: W * 0.6 - m.x * W * k, y: H * 0.3 - m.y * H * k });
  }, [W, H]);

  useEffect(() => {
    setSelected(null);
    setDraft(null);
    setPlacing(false);
    setAltaDef(false);
    setView({ x: 0, y: 0, k: 1 });
    if (!regionId) {
      setMarkers([]);
      return;
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("regiao") !== regionId) url.searchParams.delete("ponto");
    url.searchParams.set("regiao", regionId);
    window.history.replaceState(null, "", url);
    let vivo = true;
    setLoadingMarkers(true);
    pedir<{ markers: MapMarker[] }>(`/api/map/regions/${regionId}/markers`)
      .then((d) => {
        if (!vivo) return;
        setMarkers(d.markers);
        // Link de um ponto: abre a região já focada nele.
        const alvo = pontoDaUrl.current && d.markers.find((m) => m.id === pontoDaUrl.current);
        pontoDaUrl.current = null;
        if (alvo) requestAnimationFrame(() => focarEm(alvo, 4));
      })
      .catch((e) => vivo && setError((e as Error).message))
      .finally(() => vivo && setLoadingMarkers(false));
    return () => {
      vivo = false;
    };
    // focarEm muda com W/H; aqui só a troca de região importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionId]);

  // A alta definição só carrega quando a tela pede mais detalhe do que a versão leve tem (e fica depois disso).
  useEffect(() => {
    if (region?.hasPreview && !altaDef && larguraTela * view.k > larguraLeve * 1.1) setAltaDef(true);
  }, [region?.hasPreview, altaDef, larguraTela, view.k, larguraLeve]);

  const visible = useMemo(() => {
    const nq = q.trim().toLowerCase();
    return markers.filter(
      (m) => enabled.has(m.kind) && (!esconderPegos || !peguei.has(m.id)) && (!nq || m.name.toLowerCase().includes(nq) || m.note.toLowerCase().includes(nq)),
    );
  }, [markers, enabled, q, esconderPegos, peguei]);
  const counts = useMemo(
    () => Object.fromEntries(markerKinds.map((k) => {
      const da = markers.filter((m) => m.kind === k);
      return [k, { total: da.length, pegos: da.filter((m) => peguei.has(m.id)).length }];
    })) as Record<MarkerKind, { total: number; pegos: number }>,
    [markers, peguei],
  );

  /* ── zoom, arrasto e pinça ── */
  const limitar = useCallback(
    (v: View): View => {
      // Não deixa a imagem sumir da tela: pelo menos um quarto dela fica visível.
      const minX = W / 4 - W * v.k, maxX = (W * 3) / 4;
      const minY = H / 4 - H * v.k, maxY = (H * 3) / 4;
      return { k: v.k, x: Math.min(maxX, Math.max(minX, v.x)), y: Math.min(maxY, Math.max(minY, v.y)) };
    },
    [W, H],
  );
  const zoomEm = useCallback(
    (k: number, cx: number, cy: number, base?: View) =>
      setView((atual) => {
        const v = base ?? atual;
        const nk = Math.min(MAX_ZOOM, Math.max(1, k));
        const f = nk / v.k;
        return limitar({ k: nk, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
      }),
    [limitar],
  );
  const zoom = useCallback((factor: number, cx = W / 2, cy = H / 2) => setView((v) => {
    const nk = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
    const f = nk / v.k;
    return limitar({ k: nk, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
  }), [W, H, limitar]);

  const naTela = useCallback(
    (clientX: number, clientY: number) => {
      const r = svgRef.current!.getBoundingClientRect();
      return { sx: ((clientX - r.left) / r.width) * W, sy: ((clientY - r.top) / r.height) * H };
    },
    [W, H],
  );
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([e]) => setLarguraTela(e.contentRect.width || 1000));
    ro.observe(svg);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sx, sy } = naTela(e.clientX, e.clientY);
      zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, sx, sy);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      svg.removeEventListener("wheel", onWheel);
    };
  }, [region?.id, naTela, zoom]);

  /* ── ações ── */
  const marcarPeguei = (id: string) =>
    setPeguei((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      localStorage.setItem(PEGUEI_KEY, JSON.stringify([...n].slice(-5000)));
      return n;
    });

  const copiarLink = async (m: MapMarker) => {
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ regiao: m.regionId, ponto: m.id }).toString();
    try {
      await navigator.clipboard.writeText(url.toString());
      setAviso("Link copiado.");
    } catch {
      window.prompt("Copie o link do ponto:", url.toString());
    }
    setTimeout(() => setAviso(null), 2500);
  };

  const alternarTelaCheia = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await raizRef.current?.requestFullscreen();
    } catch {
      setError("Seu navegador não deixou abrir em tela cheia.");
    }
  };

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
  const alternarMarcar = () => {
    setPlacing((p) => !p);
    setSelected(null);
    if (draft && !draft.id) setDraft(null);
  };

  const sel = markers.find((m) => m.id === selected) ?? null;
  const podeMexer = (m: MapMarker) => m.mine || viewer.staff;
  const total = markers.length;
  const pegosTotal = markers.filter((m) => peguei.has(m.id)).length;

  if (regions === null) return <div className="aspect-[4/3] w-full animate-pulse border border-tide bg-night/50" aria-label="Carregando mapa" />;

  const botao = "flex h-10 w-10 items-center justify-center bg-abyss text-mist hover:text-antenna";

  return (
    <div
      ref={raizRef}
      className={cn("grid gap-6", painel ? "lg:grid-cols-[18rem_1fr]" : "lg:grid-cols-1", telaCheia && "h-screen overflow-y-auto bg-abyss p-4 lg:overflow-hidden")}
      data-lenis-prevent={telaCheia || undefined}
    >
      <aside className={cn("order-2 space-y-6 lg:order-1", !painel && "lg:hidden", telaCheia && "lg:overflow-y-auto lg:pr-2")}>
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
              <div className="mb-2 flex items-center justify-between gap-2">
                <legend className="hud-label">Categorias</legend>
                <span className="flex gap-2 text-xs">
                  <button type="button" className="text-fog hover:text-mist" onClick={() => setEnabled(new Set(markerKinds))}>Todas</button>
                  <span className="text-dim">·</span>
                  <button type="button" className="text-fog hover:text-mist" onClick={() => setEnabled(new Set())}>Nenhuma</button>
                </span>
              </div>
              {markerKinds.map((k) => (
                <label key={k} className={cn("flex min-h-10 cursor-pointer items-center gap-3 text-sm", enabled.has(k) ? "text-fog" : "text-dim")}>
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
                    className="sr-only"
                  />
                  <KindIcon kind={k} className={cn(!enabled.has(k) && "opacity-35")} />
                  <span className="flex-1">{markerKindLabel[k]}</span>
                  <span className="font-mono text-xs tabular-nums text-dim">
                    {counts[k].pegos > 0 ? `${counts[k].pegos}/${counts[k].total}` : counts[k].total}
                  </span>
                </label>
              ))}
            </fieldset>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="hud-label">
                  Pontos {loadingMarkers && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" aria-label="carregando" />}
                </p>
                {total > 0 && <span className="font-mono text-xs tabular-nums text-dim">{pegosTotal}/{total} pegos</span>}
              </div>
              <label className="mb-2 flex min-h-9 cursor-pointer items-center gap-2 text-xs text-fog">
                <input type="checkbox" className="h-4 w-4 accent-[#a8dd5c]" checked={esconderPegos} onChange={(e) => setEsconderPegos(e.target.checked)} />
                Esconder os que já peguei
              </label>
              {visible.length === 0 ? (
                <p className="text-sm text-dim">{markers.length ? "Nenhum ponto com esses filtros." : "Ninguém marcou nada nesta região ainda."}</p>
              ) : (
                <ul className="max-h-72 space-y-0.5 overflow-y-auto" data-lenis-prevent>
                  {visible.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => focarEm(m)}
                        className={cn("flex min-h-9 w-full items-center gap-2 px-2 text-left text-sm", selected === m.id ? "bg-night text-ember" : "text-fog hover:text-mist", peguei.has(m.id) && "opacity-55")}
                      >
                        <KindIcon kind={m.kind} className="h-4 w-4 [&_svg]:h-2.5 [&_svg]:w-2.5" />
                        <span className="flex-1 truncate">{m.name}</span>
                        {peguei.has(m.id) && <Check className="h-3.5 w-3.5 text-lime" aria-label="já peguei" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              {viewer.member ? (
                <>
                  <button type="button" onClick={alternarMarcar} aria-pressed={placing} className={cn("btn w-full justify-center !min-h-10", placing ? "btn-primary" : "btn-ghost")}>
                    <Crosshair className="h-4 w-4" aria-hidden /> {placing ? "Clique no mapa…" : draft?.id ? "Escolher outro lugar" : "Marcar um ponto"}
                  </button>
                  <p className="mt-2 text-xs text-dim">Todo mundo vê os pontos. A staff do site pode editar ou apagar qualquer um.</p>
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
              {viewer.staff ? "Suba o mapa da primeira região, tirado do jogo, no painel ao lado." : "O mapa das regiões ainda vai ser colocado. Depois disso, qualquer pessoa que entrar com o Discord pode marcar pontos."}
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
              className={cn(
                "w-full touch-none select-none border border-tide bg-[#06191f]",
                telaCheia ? "max-h-[calc(100vh-2rem)]" : "max-h-[80vh]",
                placing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
              )}
              onPointerDown={(e) => {
                (e.target as Element).setPointerCapture?.(e.pointerId);
                toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (toques.current.size === 2) {
                  // Dois dedos: zoom de pinça em volta do meio dos dedos.
                  const [a, b] = [...toques.current.values()];
                  const meio = naTela((a.x + b.x) / 2, (a.y + b.y) / 2);
                  pinca.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, vx: view.x, vy: view.y, cx: meio.sx, cy: meio.sy };
                  drag.current = null;
                  return;
                }
                drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
              }}
              onPointerMove={(e) => {
                if (!toques.current.has(e.pointerId)) return;
                toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                const p = pinca.current;
                if (p && toques.current.size >= 2) {
                  const [a, b] = [...toques.current.values()];
                  const fator = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, p.dist);
                  zoomEm(p.k * fator, p.cx, p.cy, { k: p.k, x: p.vx, y: p.vy });
                  return;
                }
                const d = drag.current;
                if (!d) return;
                const r = svgRef.current!.getBoundingClientRect();
                const dx = ((e.clientX - d.x) / r.width) * W;
                const dy = ((e.clientY - d.y) / r.height) * H;
                if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) d.moved = true;
                if (d.moved) setView((v) => limitar({ ...v, x: d.vx + dx, y: d.vy + dy }));
              }}
              onPointerUp={(e) => {
                toques.current.delete(e.pointerId);
                if (pinca.current) {
                  if (toques.current.size < 2) pinca.current = null;
                  drag.current = null;
                  return;
                }
                const d = drag.current;
                drag.current = null;
                if (!d || d.moved) return;
                if (placing) {
                  const { sx, sy } = naTela(e.clientX, e.clientY);
                  const x = Math.min(1, Math.max(0, (sx - view.x) / view.k / W));
                  const y = Math.min(1, Math.max(0, (sy - view.y) / view.k / H));
                  setDraft((dr) => (dr ? { ...dr, x, y } : { x, y, kind: "poi", name: "", note: "" }));
                  setPlacing(false);
                } else if ((e.target as Element).tagName === "image") setSelected(null);
              }}
              onPointerCancel={(e) => {
                toques.current.delete(e.pointerId);
                pinca.current = null;
                drag.current = null;
              }}
              onDoubleClick={(e) => {
                if (placing) return;
                const { sx, sy } = naTela(e.clientX, e.clientY);
                zoom(2, sx, sy);
              }}
            >
              <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                <image href={`/api/map/regions/${region.id}/image?t=leve&v=${region.version}`} width={W} height={H} preserveAspectRatio="none" />
                {altaDef && <image href={`/api/map/regions/${region.id}/image?v=${region.version}`} width={W} height={H} preserveAspectRatio="none" />}
                {visible.map((m) => {
                  const Icon = KIND_ICON[m.kind];
                  const pego = peguei.has(m.id);
                  return (
                    <g
                      key={m.id}
                      transform={`translate(${m.x * W} ${m.y * H}) scale(${u / view.k})`}
                      className="cursor-pointer"
                      opacity={pego ? 0.5 : 1}
                      onPointerUp={(e) => {
                        if (placing || drag.current?.moved || pinca.current) return;
                        e.stopPropagation();
                        toques.current.delete(e.pointerId);
                        drag.current = null;
                        setSelected(m.id);
                        setDraft(null);
                      }}
                    >
                      <title>{m.name}</title>
                      {selected === m.id && <circle r="19" fill="none" stroke={markerKindColor[m.kind]} strokeWidth="2.5" />}
                      <circle r="13" fill={markerKindColor[m.kind]} stroke="#04141a" strokeWidth="2.5" />
                      <Icon x={-8} y={-8} width={16} height={16} color="#04141a" strokeWidth={2.4} />
                      {pego && (
                        <g transform="translate(10 -10)">
                          <circle r="6.5" fill="#a8dd5c" stroke="#04141a" strokeWidth="1.5" />
                          <path d="M-3 0 L-1 2.2 L3 -2" fill="none" stroke="#04141a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </g>
                      )}
                    </g>
                  );
                })}
                {draft && (
                  <g transform={`translate(${draft.x * W} ${draft.y * H}) scale(${u / view.k})`} pointerEvents="none">
                    <circle r="10" fill="#fff" stroke="#04141a" strokeWidth="3" />
                    <circle r="18" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="2" />
                  </g>
                )}
              </g>
            </svg>

            <div className="absolute right-3 top-3 flex flex-col gap-px bg-tide/60">
              <button type="button" aria-label="Aproximar" onClick={() => zoom(1.5)} className={botao}><Plus className="h-4 w-4" /></button>
              <button type="button" aria-label="Afastar" onClick={() => zoom(1 / 1.5)} className={botao}><Minus className="h-4 w-4" /></button>
              <button type="button" aria-label="Redefinir visão" onClick={() => setView({ x: 0, y: 0, k: 1 })} className={botao}><RotateCcw className="h-4 w-4" /></button>
              <button type="button" aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"} onClick={alternarTelaCheia} className={botao}>
                {telaCheia ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button type="button" aria-label={painel ? "Esconder o painel" : "Mostrar o painel"} aria-pressed={!painel} onClick={() => setPainel((p) => !p)} className={cn(botao, "hidden lg:flex")}>
                {painel ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>
              {viewer.member && (
                <button
                  type="button"
                  aria-label={placing ? "Cancelar: não marcar ponto" : "Marcar um ponto"}
                  aria-pressed={placing}
                  onClick={alternarMarcar}
                  className={cn("flex h-10 w-10 items-center justify-center", placing ? "bg-lime text-night" : "bg-abyss text-mist hover:text-antenna")}
                >
                  <Crosshair className="h-4 w-4" />
                </button>
              )}
            </div>
            {placing && <p className="pointer-events-none absolute left-3 top-3 bg-abyss/90 px-3 py-2 text-xs text-mist">Toque no mapa onde fica o ponto</p>}
            {!placing && !painel && <p className="pointer-events-none absolute left-3 top-3 bg-abyss/80 px-3 py-2 font-mono text-xs tracking-wider text-fog">{region.name.toUpperCase()}</p>}
            {aviso && <p role="status" className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 bg-lime px-3 py-2 text-xs font-semibold text-night">{aviso}</p>}

            {sel && !draft && (
              <div className="frame mt-3 w-full p-4 text-sm sm:absolute sm:bottom-3 sm:left-3 sm:mt-0 sm:w-[min(22rem,calc(100%-1.5rem))]">
                <div className="flex items-start justify-between gap-3">
                  <p className="hud-label flex items-center gap-2" style={{ color: markerKindColor[sel.kind] }}>
                    <KindIcon kind={sel.kind} className="h-4 w-4 [&_svg]:h-2.5 [&_svg]:w-2.5" /> {markerKindLabel[sel.kind]}
                  </p>
                  <button type="button" aria-label="Fechar" onClick={() => setSelected(null)} className="text-dim hover:text-mist"><X className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-base text-mist">{sel.name}</p>
                {sel.note && <p className="mt-2 whitespace-pre-line text-fog">{sel.note}</p>}
                <p className="mt-2 text-xs text-dim">Marcado em {quando(sel.createdAt)}{sel.mine && " · por você"}</p>
                <div className="mt-3 flex flex-wrap gap-1 border-t border-tide/60 pt-3">
                  <button
                    type="button"
                    aria-pressed={peguei.has(sel.id)}
                    onClick={() => marcarPeguei(sel.id)}
                    className={cn("flex min-h-9 items-center gap-1.5 rounded px-3", peguei.has(sel.id) ? "bg-lime/15 text-lime" : "text-fog hover:bg-night hover:text-mist")}
                  >
                    <Check className="h-4 w-4" aria-hidden /> {peguei.has(sel.id) ? "Já peguei" : "Marcar como pego"}
                  </button>
                  <button type="button" onClick={() => copiarLink(sel)} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-fog hover:bg-night hover:text-mist">
                    <Link2 className="h-4 w-4" aria-hidden /> Copiar link
                  </button>
                  {podeMexer(sel) && (
                    <>
                      <button type="button" onClick={() => setDraft({ id: sel.id, x: sel.x, y: sel.y, kind: sel.kind, name: sel.name, note: sel.note })} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-fog hover:bg-night hover:text-mist">
                        <Pencil className="h-4 w-4" aria-hidden /> Editar
                      </button>
                      <button type="button" onClick={() => apagarPonto(sel)} className="flex min-h-9 items-center gap-1.5 rounded px-3 text-fog hover:bg-night hover:text-danger">
                        <Trash2 className="h-4 w-4" aria-hidden /> Apagar
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {draft && (
              <form
                className="frame mt-3 w-full space-y-3 p-4 text-sm sm:absolute sm:bottom-3 sm:left-3 sm:mt-0 sm:w-[min(22rem,calc(100%-1.5rem))]"
                onSubmit={(e) => {
                  e.preventDefault();
                  salvarPonto();
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="hud-label">{draft.id ? "Editar ponto" : "Novo ponto"}</p>
                  <button type="button" aria-label="Cancelar" onClick={() => { setDraft(null); setPlacing(false); }} className="text-dim hover:text-mist"><X className="h-4 w-4" /></button>
                </div>
                <fieldset>
                  <legend className="mb-1 block text-xs text-dim">Categoria</legend>
                  <div className="grid grid-cols-4 gap-1">
                    {markerKinds.map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={draft.kind === k}
                        title={markerKindLabel[k]}
                        onClick={() => setDraft({ ...draft, kind: k })}
                        className={cn("flex min-h-10 flex-col items-center justify-center gap-1 rounded border px-1 py-1.5 text-[10px] leading-tight", draft.kind === k ? "border-mist bg-night text-mist" : "border-tide/60 text-dim hover:text-fog")}
                      >
                        <KindIcon kind={k} />
                        <span className="sr-only sm:not-sr-only sm:line-clamp-1">{markerKindLabel[k].split(" ")[0]}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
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

/** Painel da staff: subir, renomear, trocar o mapa e apagar regiões. */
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
      onError("Imagem grande demais (máximo 30 MB).");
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
        <p className="text-xs text-dim">Mapa da região tirado do jogo (PNG, JPG ou WEBP, até 30 MB). Quanto maior a imagem, mais detalhe ao aproximar.</p>
        <input className="input" required minLength={MAP_LIMITS.regionName.min} maxLength={MAP_LIMITS.regionName.max} placeholder="Nome da região" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome da região" />
        <input ref={fileRef} type="file" required accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs text-fog file:mr-3 file:rounded file:border-0 file:bg-night file:px-3 file:py-2 file:text-mist" aria-label="Mapa da região" />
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
              <ImagePlus className="h-4 w-4" aria-hidden /> Trocar mapa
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
          <p className="text-xs text-dim">Ao trocar o mapa, os pontos ficam no mesmo lugar relativo. Use uma imagem com o mesmo enquadramento.</p>
        </div>
      )}
    </details>
  );
}
