import type { Availability } from "@/lib/types";

export const tools: { id: string; name: string; description: string; status: Availability; href?: string; needs?: string }[] = [
  { id: "event-tracker", name: "Event Tracker", description: "Eventos ativos e próximos com contagem regressiva.", status: "beta", href: "/aion2/events" },
  { id: "boss-tracker", name: "World Boss Tracker", description: "Surgimentos, status e notificações no navegador.", status: "beta", href: "/aion2/world-bosses" },
  { id: "journal", name: "Diário de atividades", description: "Checklist diário e semanal salvo no seu navegador.", status: "available", href: "/aion2/tools#diario" },
  { id: "build-planner", name: "Build Planner", description: "Planeje níveis e habilidades equipadas a partir de um personagem real; salve e compartilhe.", status: "beta", href: "/aion2/tools/builds", needs: "Habilidades da classe (dados oficiais)" },
  { id: "skill-calc", name: "Skill Calculator", description: "Distribuição de pontos de habilidade.", status: "planned", needs: "Árvore de habilidades oficial" },
  { id: "crafting-calc", name: "Crafting Calculator", description: "Custos e etapas de fabricação.", status: "planned", needs: "Receitas e materiais" },
  { id: "equipment-planner", name: "Equipment Planner", description: "Veja o conjunto de um personagem e teste outros itens da classe, no encantamento que quiser.", status: "beta", href: "/aion2/tools/planejador", needs: "Catálogo de itens vistos nos personagens (dados oficiais)" },
  { id: "equipment-compare", name: "Comparador de equipamentos", description: "Escolha dois personagens e veja a diferença de atributos, slot por slot.", status: "beta", href: "/aion2/tools/comparador", needs: "Equipamentos dos personagens (dados oficiais)" },
  { id: "materials-calc", name: "Calculadora de materiais", description: "Quantidade total de materiais para um objetivo.", status: "planned", needs: "Receitas e taxas" },
];
