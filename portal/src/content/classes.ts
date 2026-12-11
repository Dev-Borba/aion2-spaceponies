import type { Aion2Class, ClassArchetype } from "@/lib/types";

/**
 * As 8 classes de AION 2 (Global).
 *
 * Nomes e descrições: aba "Classes" de https://aion2.plaync.com/en-us/about/index (conferido em 10/12/2026).
 * Os resumos abaixo são nossos, em pt-BR, a partir dessa descrição — sem acrescentar habilidades,
 * armas ou números que o site oficial não informa.
 * Uso interno: estas referências não aparecem para o visitante.
 */

export const CLASSES_REVIEWED_AT = "2026-12-10";

export const archetypeLabel: Record<ClassArchetype, string> = {
  defesa: "Defesa",
  "corpo-a-corpo": "Corpo a corpo",
  furtivo: "Furtivo",
  distancia: "Distância",
  magia: "Magia",
  suporte: "Suporte",
  cura: "Cura",
};

export const classes: Aion2Class[] = [
  {
    slug: "gladiator",
    name: "Gladiator",
    archetype: "corpo-a-corpo",
    role: "Linha de frente",
    summary: "Vanguarda que vai na frente do grupo com uma lâmina enorme e abre caminho no campo de batalha na base da força bruta.",
    traits: ["Linha de frente", "Lâmina colossal", "Avanço agressivo"],
    accent: "var(--color-danger)",
    demo: false,
  },
  {
    slug: "templar",
    name: "Templar",
    archetype: "defesa",
    role: "Defesa",
    summary: "Guardião juramentado que segura a linha como uma muralha e protege o grupo atrás de um escudo que não cede.",
    traits: ["Escudo", "Segura a linha", "Proteção do grupo"],
    accent: "var(--color-gold)",
    demo: false,
  },
  {
    slug: "assassin",
    name: "Assassin",
    archetype: "furtivo",
    role: "Dano furtivo",
    summary: "Age nas sombras: se aproxima sem ser visto e ataca em silêncio, com golpes rápidos e letais.",
    traits: ["Furtividade", "Aproximação silenciosa", "Golpes letais"],
    accent: "var(--color-rune)",
    demo: false,
  },
  {
    slug: "ranger",
    name: "Ranger",
    archetype: "distancia",
    role: "Dano à distância",
    summary: "Caçador paciente que controla a luta de longe e resolve o combate com um único disparo certeiro.",
    traits: ["Combate à distância", "Disparo decisivo", "Caçador silencioso"],
    accent: "var(--color-lime)",
    demo: false,
  },
  {
    slug: "chanter",
    name: "Chanter",
    archetype: "suporte",
    role: "Suporte",
    summary: "Guardião veterano que fortalece os aliados com bênçãos divinas e mantém o grupo protegido durante a luta.",
    traits: ["Bênçãos", "Fortalece aliados", "Proteção"],
    accent: "var(--color-antenna)",
    demo: false,
  },
  {
    slug: "cleric",
    name: "Cleric",
    archetype: "cura",
    role: "Cura",
    summary: "Pastor sagrado que mantém o grupo de pé com o toque suave da luz.",
    traits: ["Cura", "Magia da luz", "Sustenta o grupo"],
    accent: "var(--color-mist)",
    demo: false,
  },
  {
    slug: "sorcerer",
    name: "Sorcerer",
    archetype: "magia",
    role: "Dano mágico",
    summary: "Arauto da destruição que varre os inimigos com uma tempestade de poder arcano.",
    traits: ["Poder arcano", "Tempestade arcana", "Destruição"],
    accent: "var(--color-ember)",
    demo: false,
  },
  {
    slug: "spiritmaster",
    name: "Spiritmaster",
    archetype: "magia",
    role: "Magia elemental",
    summary: "Arauto dos espíritos que comanda o campo de batalha com o poder dos elementos.",
    traits: ["Espíritos", "Poder elemental", "Controle do campo"],
    accent: "var(--color-aurora)",
    demo: false,
  },
];

export const allClassPages = () => classes;
