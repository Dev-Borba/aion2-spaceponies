/**
 * Mapa da comunidade (seguro para o navegador).
 * O jogo não publica mapa oficial: a staff do site sobe o mapa de cada região, tirado do jogo,
 * e qualquer pessoa que entrar com o Discord marca os pontos. Nada aqui é inventado pelo site.
 */
export type MarkerKind = "boss" | "npc" | "vendedor" | "missao" | "recurso" | "cubo" | "portal" | "poi";

/** Categorias genéricas: o site não afirma nada do jogo, só organiza o que a comunidade marca. */
export const markerKindLabel: Record<MarkerKind, string> = {
  boss: "Bosses",
  npc: "NPCs",
  vendedor: "Vendedores",
  missao: "Missões",
  recurso: "Coletas e recursos",
  cubo: "Cubos escondidos",
  portal: "Portais e teleportes",
  poi: "Pontos de interesse",
};
export const markerKindColor: Record<MarkerKind, string> = {
  boss: "#ff6b5e",
  npc: "#34e3c4",
  vendedor: "#f2b544",
  missao: "#f6d42a",
  recurso: "#a8dd5c",
  cubo: "#c99bff",
  portal: "#5fb7ff",
  poi: "#e86bd8",
};
export const markerKinds = Object.keys(markerKindLabel) as MarkerKind[];

/** Liga o aviso de manutenção na página do mapa. Volte para false para reabrir. */
export const MAPA_EM_MANUTENCAO = true;

export const MAP_LIMITS = {
  regionName: { min: 2, max: 40 },
  markerName: { min: 2, max: 60 },
  markerNote: 300,
  /** Arquivo enviado pela staff (antes de converter). */
  uploadBytes: 30 * 1024 * 1024,
  /** Lado maior do mapa guardado em alta definição. */
  imageSide: 8192,
  /** Lado maior da versão leve, que abre primeiro. */
  previewSide: 2048,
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
  /** Tem versão leve separada (mapas maiores que previewSide). */
  hasPreview: boolean;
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
