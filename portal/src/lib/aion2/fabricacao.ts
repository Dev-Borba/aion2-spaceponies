/**
 * Conta de fabricação a partir das receitas que a staff cadastra (o jogo não publica receitas).
 * Funciona no navegador e no servidor: não depende de nada além das receitas passadas.
 */

export type Ingrediente = { nome: string; quantidade: number };
export type Receita = {
  id: string;
  produto: string;
  /** Quantos itens saem de uma fabricação. */
  rende: number;
  /** Kinah gasto em cada fabricação (0 = sem taxa cadastrada). */
  taxa: number;
  categoria: string;
  nota: string;
  ingredientes: Ingrediente[];
  atualizadoEm?: string;
};

export const RECEITA_LIMITES = { nome: 80, categoria: 40, nota: 300, ingredientes: 20, quantidade: 1_000_000, taxa: 1_000_000_000 };

export const chave = (nome: string) => nome.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");

export type Etapa = {
  receita: Receita;
  /** Quantos itens precisam sair desta etapa (já descontado o que você tem). */
  precisa: number;
  fabricacoes: number;
  sobra: number;
  ingredientes: { nome: string; quantidade: number; temReceita: boolean }[];
  taxa: number;
  /** Profundidade na árvore: 0 é o objetivo. */
  nivel: number;
};
export type Material = { nome: string; precisa: number; tem: number; falta: number };
export type Plano = { etapas: Etapa[]; materiais: Material[]; taxaTotal: number; ciclos: string[]; usadoDoEstoque: Material[] };

/**
 * Monta o plano: o que fabricar, quantas vezes e quais materiais básicos (sem receita) comprar ou coletar.
 * As etapas saem na ordem de fazer: primeiro os intermediários, por último os objetivos.
 */
export function planejar(receitas: Receita[], alvos: { produto: string; quantidade: number }[], estoque: Record<string, number> = {}): Plano {
  const porChave = new Map(receitas.map((r) => [chave(r.produto), r]));
  const est = new Map(Object.entries(estoque).map(([k, v]) => [chave(k), Math.max(0, Math.floor(v) || 0)]));
  const nomes = new Map<string, string>();
  const nomeDe = (n: string) => {
    const k = chave(n);
    if (!nomes.has(k)) nomes.set(k, porChave.get(k)?.produto ?? n.trim());
    return k;
  };

  // Ordem topológica a partir dos objetivos (produto antes dos ingredientes). Ciclos viram material básico.
  const ordem: string[] = [];
  const estado = new Map<string, 1 | 2>();
  const ciclos = new Set<string>();
  const profundidade = new Map<string, number>();
  const visitar = (k: string, d: number) => {
    profundidade.set(k, Math.max(profundidade.get(k) ?? 0, d));
    const s = estado.get(k);
    if (s === 2) return;
    if (s === 1) {
      ciclos.add(nomes.get(k) ?? k);
      return;
    }
    estado.set(k, 1);
    for (const i of porChave.get(k)?.ingredientes ?? []) visitar(nomeDe(i.nome), d + 1);
    estado.set(k, 2);
    ordem.push(k);
  };
  const demanda = new Map<string, number>();
  for (const a of alvos) {
    const q = Math.max(0, Math.floor(a.quantidade) || 0);
    if (!q) continue;
    const k = nomeDe(a.produto);
    demanda.set(k, (demanda.get(k) ?? 0) + q);
    visitar(k, 0);
  }
  ordem.reverse();
  const emCiclo = new Set([...ciclos].map(chave));

  const etapas: Etapa[] = [];
  const brutos = new Map<string, number>();
  const usado: Material[] = [];
  for (const k of ordem) {
    const precisaTotal = demanda.get(k) ?? 0;
    if (!precisaTotal) continue;
    const tem = est.get(k) ?? 0;
    const usa = Math.min(tem, precisaTotal);
    if (usa) usado.push({ nome: nomes.get(k) ?? k, precisa: precisaTotal, tem: usa, falta: precisaTotal - usa });
    const precisa = precisaTotal - usa;
    const r = porChave.get(k);
    if (!r || emCiclo.has(k)) {
      if (precisa) brutos.set(k, (brutos.get(k) ?? 0) + precisa);
      continue;
    }
    if (!precisa) continue;
    const rende = Math.max(1, r.rende);
    const fabricacoes = Math.ceil(precisa / rende);
    const ingredientes = r.ingredientes.map((i) => {
      const ik = nomeDe(i.nome);
      const q = i.quantidade * fabricacoes;
      demanda.set(ik, (demanda.get(ik) ?? 0) + q);
      return { nome: nomes.get(ik) ?? i.nome, quantidade: q, temReceita: porChave.has(ik) && !emCiclo.has(ik) };
    });
    etapas.push({ receita: r, precisa, fabricacoes, sobra: fabricacoes * rende - precisa, ingredientes, taxa: fabricacoes * r.taxa, nivel: profundidade.get(k) ?? 0 });
  }

  const materiais = [...brutos].map(([k, falta]) => {
    const u = usado.find((x) => chave(x.nome) === k);
    return { nome: nomes.get(k) ?? k, precisa: falta + (u?.tem ?? 0), tem: u?.tem ?? 0, falta };
  });
  materiais.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { etapas: etapas.reverse(), materiais, taxaTotal: etapas.reduce((s, e) => s + e.taxa, 0), ciclos: [...ciclos], usadoDoEstoque: usado };
}

export const numeroBR = (n: number) => n.toLocaleString("pt-BR");
