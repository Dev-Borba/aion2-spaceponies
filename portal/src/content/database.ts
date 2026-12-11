import type { DbCategory, DbEntry } from "@/lib/types";

export const dbCategories: { id: DbCategory; label: string }[] = [
  { id: "equipamentos", label: "Equipamentos" },
  { id: "armas", label: "Armas" },
  { id: "armaduras", label: "Armaduras" },
  { id: "acessorios", label: "Acessórios" },
  { id: "materiais", label: "Materiais" },
  { id: "consumiveis", label: "Consumíveis" },
  { id: "npcs", label: "NPCs" },
  { id: "monstros", label: "Monstros" },
  { id: "bosses", label: "Bosses" },
  { id: "missoes", label: "Missões" },
  { id: "habilidades", label: "Habilidades" },
  { id: "crafting", label: "Crafting" },
];

export const rarities = ["comum", "incomum", "raro", "heroico", "lendario", "mitico"] as const;

/**
 * ⚠ ENTRADAS DEMONSTRATIVAS. Servem para validar busca, filtros e páginas individuais.
 * Integração futura: importar de fonte autorizada respeitando o schema DbEntry.
 */
const make = (n: number, category: DbCategory, rarity: DbEntry["rarity"], level: number, tags: string[]): DbEntry => ({
  slug: `demo-${category}-${n}`,
  name: `${dbCategories.find((c) => c.id === category)!.label.replace(/s$/, "")} de exemplo ${n}`,
  category,
  rarity,
  level,
  tags: ["demo", ...tags],
  description: "Entrada fictícia usada para demonstrar a estrutura da database. Não corresponde a nenhum item real do jogo.",
  attributes: { "Atributo A": 100 + n * 7, "Atributo B": `${5 + n}%` },
  demo: true,
  source: { label: "Demonstração" },
});

export const dbEntries: DbEntry[] = [
  make(1, "armas", "raro", 20, ["corpo a corpo"]),
  make(2, "armas", "heroico", 35, ["à distância"]),
  make(1, "armaduras", "incomum", 15, ["pesada"]),
  make(2, "armaduras", "lendario", 45, ["leve"]),
  make(1, "acessorios", "raro", 30, ["anel"]),
  make(1, "materiais", "comum", 1, ["coleta"]),
  make(2, "materiais", "incomum", 10, ["refino"]),
  make(1, "consumiveis", "comum", 5, ["poção"]),
  make(1, "npcs", undefined, 0, ["mercador"]),
  make(1, "monstros", undefined, 25, ["elite"]),
  make(1, "bosses", undefined, 50, ["world boss"]),
  make(1, "missoes", undefined, 12, ["história"]),
  make(1, "habilidades", undefined, 10, ["ativa"]),
  make(1, "crafting", "raro", 28, ["receita"]),
  make(1, "equipamentos", "mitico", 60, ["conjunto"]),
];
