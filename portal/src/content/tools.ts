import type { Availability } from "@/lib/types";

export const tools: { id: string; name: string; description: string; status: Availability; href?: string; needs?: string }[] = [
  { id: "event-tracker", name: "Event Tracker", description: "Eventos ativos e próximos com contagem regressiva.", status: "beta", href: "/aion2/events" },
  { id: "boss-tracker", name: "World Boss Tracker", description: "Surgimentos, status e notificações no navegador.", status: "beta", href: "/aion2/world-bosses" },
  { id: "journal", name: "Diário de atividades", description: "Checklist diário e semanal salvo no seu navegador.", status: "available", href: "/aion2/tools#diario" },
  { id: "build-planner", name: "Build Planner", description: "Planeje níveis e habilidades equipadas a partir de um personagem real; salve e compartilhe.", status: "beta", href: "/aion2/tools/builds", needs: "Habilidades da classe (dados oficiais)" },
  { id: "skill-calc", name: "Habilidades dos jogadores", description: "Por classe: quais habilidades os jogadores equipam e em que nível.", status: "beta", href: "/aion2/tools/habilidades", needs: "Habilidades dos personagens lidos (dados oficiais)" },
  { id: "crafting-calc", name: "Crafting Calculator", description: "Etapas, materiais e taxa para fabricar um item.", status: "beta", href: "/aion2/tools/fabricacao", needs: "Receitas cadastradas pela staff" },
  { id: "equipment-planner", name: "Equipment Planner", description: "Veja o conjunto de um personagem e teste outros itens da classe, no encantamento que quiser.", status: "beta", href: "/aion2/tools/planejador", needs: "Catálogo de itens vistos nos personagens (dados oficiais)" },
  { id: "equipment-compare", name: "Comparador de equipamentos", description: "Escolha dois personagens e veja a diferença de atributos, slot por slot.", status: "beta", href: "/aion2/tools/comparador", needs: "Equipamentos dos personagens (dados oficiais)" },
  { id: "materials-calc", name: "Calculadora de materiais", description: "Quantidade total de materiais para um objetivo, descontando o que você já tem.", status: "beta", href: "/aion2/tools/materiais", needs: "Receitas cadastradas pela staff" },
  { id: "recipes", name: "Receitas", description: "Receitas de fabricação cadastradas pela staff da SpacePonies.", status: "beta", href: "/aion2/tools/receitas", needs: "Cadastro da staff" },
];
