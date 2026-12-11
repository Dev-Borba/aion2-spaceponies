/**
 * ⚠ MAPA DEMONSTRATIVO — regiões e coordenadas fictícias (sistema 0–1000).
 * Substitua por tiles/coordenadas oficiais quando disponíveis.
 */
export type MarkerKind = "npc" | "boss" | "recurso" | "missao" | "poi";

export const markerKindLabel: Record<MarkerKind, string> = {
  npc: "NPCs",
  boss: "Bosses",
  recurso: "Recursos",
  missao: "Missões",
  poi: "Pontos de interesse",
};

export const mapRegions = [
  { id: "r1", name: "Região demo Norte", path: "M120 140 L420 90 L520 260 L360 380 L140 330 Z" },
  { id: "r2", name: "Região demo Leste", path: "M520 260 L820 180 L900 420 L700 520 L560 420 Z" },
  { id: "r3", name: "Região demo Sul", path: "M140 330 L360 380 L560 420 L700 520 L620 820 L260 860 L120 600 Z" },
  { id: "r4", name: "Região demo Oeste", path: "M40 420 L140 330 L120 600 L60 640 Z" },
];

export const demoMarkers: { id: string; kind: MarkerKind; name: string; x: number; y: number; region: string }[] = [
  { id: "m1", kind: "npc", name: "NPC de exemplo — Mercador", x: 260, y: 220, region: "r1" },
  { id: "m2", kind: "boss", name: "World Boss A (demo)", x: 700, y: 330, region: "r2" },
  { id: "m3", kind: "recurso", name: "Recurso de exemplo", x: 420, y: 600, region: "r3" },
  { id: "m4", kind: "missao", name: "Missão de exemplo", x: 330, y: 300, region: "r1" },
  { id: "m5", kind: "poi", name: "Ponto de interesse (demo)", x: 520, y: 700, region: "r3" },
  { id: "m6", kind: "boss", name: "World Boss B (demo)", x: 300, y: 760, region: "r3" },
  { id: "m7", kind: "recurso", name: "Veio de minério (demo)", x: 820, y: 260, region: "r2" },
  { id: "m8", kind: "npc", name: "NPC de exemplo — Treinador", x: 90, y: 500, region: "r4" },
];
