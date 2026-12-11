/** Opções de cadastro de personagem (seguras para o navegador). */

export const gameRegions = [
  { id: "SA", label: "América Latina (SA)" },
  { id: "NAE", label: "América do Norte — Leste" },
  { id: "NAW", label: "América do Norte — Oeste" },
  { id: "EU", label: "Europa" },
  { id: "AS", label: "Ásia" },
] as const;
export type GameRegion = (typeof gameRegions)[number]["id"];

export const factions = [
  { id: "elyos", label: "Elyos" },
  { id: "asmodian", label: "Asmodian" },
] as const;
export type Faction = (typeof factions)[number]["id"];

export const MAX_CHARACTERS_PER_MEMBER = 8;

export const regionLabel = (id: string) => gameRegions.find((r) => r.id === id)?.label ?? id;
export const factionLabel = (id: string) => factions.find((f) => f.id === id)?.label ?? id;

export interface CharacterInput {
  name: string;
  region: GameRegion;
  server: string;
  faction: Faction;
  classSlug: string;
  level: number;
  combatPower: number;
  isMain: boolean;
  isPublic: boolean;
}

export interface Snapshot {
  combatPower: number;
  level: number;
  at: string;
}

/** Visão pública: nenhum dado do Discord do membro. */
export interface PublicCharacter {
  id: string;
  name: string;
  region: GameRegion;
  server: string;
  faction: Faction;
  classSlug: string;
  level: number;
  combatPower: number;
  isMain: boolean;
  updatedAt: string;
  /** variação de CP nos últimos 7 dias (null = sem histórico suficiente) */
  cpDelta7d: number | null;
  /** Nível de item lido da ficha oficial (null = ainda não conferido). */
  itemLevel: number | null;
  /** Legião que aparece na ficha oficial. */
  legion: string | null;
  /** Quando a MABEL conferiu no jogo pela última vez (null = nunca encontrou). */
  verifiedAt: string | null;
  /** Ficha do personagem dentro do site, quando ele foi encontrado no jogo. */
  sheetPath: string | null;
}

/** ok = encontrado no jogo; missing = não encontrado com esse nome e servidor; null = ainda não conferido. */
export type SyncStatus = "ok" | "missing" | null;

export interface OwnedCharacter extends PublicCharacter {
  isPublic: boolean;
  syncStatus: SyncStatus;
  history: Snapshot[];
}
