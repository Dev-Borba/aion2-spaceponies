/**
 * Mapa da comunidade (seguro para o navegador).
 * O jogo não publica mapa oficial: a staff do site sobe o mapa de cada região, tirado do jogo,
 * e qualquer pessoa que entrar com o Discord marca os pontos. Nada aqui é inventado pelo site.
 */
export type MarkerKind = "npc" | "boss" | "recurso" | "missao" | "poi";

export const markerKindLabel: Record<MarkerKind, string> = {
  npc: "NPCs",
  boss: "Bosses",
  recurso: "Recursos",
  missao: "Missões",
  poi: "Pontos de interesse",
};
export const markerKinds = Object.keys(markerKindLabel) as MarkerKind[];

export const MAP_LIMITS = {
  regionName: { min: 2, max: 40 },
  markerName: { min: 2, max: 60 },
  markerNote: 300,
  /** Arquivo enviado pela staff (antes de converter). */
  uploadBytes: 15 * 1024 * 1024,
  /** Lado maior do print guardado. */
  imageSide: 4096,
  regions: 40,
  markersPerMember: 300,
  markersPerHour: 30,
} as const;

export interface MapRegion {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Muda quando o print é trocado (para o navegador não usar o antigo). */
  version: string;
  markers: number;
}

export interface MapMarker {
  id: string;
  regionId: string;
  kind: MarkerKind;
  name: string;
  note: string;
  /** Posição no print, de 0 a 1. */
  x: number;
  y: number;
  /** Quem está vendo foi quem marcou. */
  mine: boolean;
  createdAt: string;
  updatedAt: string;
}

/** O que quem está vendo pode fazer no mapa. */
export interface MapViewer {
  loggedIn: boolean;
  member: boolean;
  staff: boolean;
}
