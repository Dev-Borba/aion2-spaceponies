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
}

export interface OwnedCharacter extends PublicCharacter {
  isPublic: boolean;
  history: Snapshot[];
}
