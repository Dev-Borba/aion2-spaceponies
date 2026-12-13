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

/** Abas da janela Criação do jogo: profissão e as subcategorias dela, na ordem do jogo. */
export const PROFISSOES: { nome: string; subs: string[] }[] = [
  { nome: "Armaria", subs: ["Montante", "Espada Longa", "Adaga", "Maça", "Guarda-braço", "Material"] },
  { nome: "Armoraria", subs: ["Elmo", "Espaldeiras", "Torso", "Pernas", "Luvas", "Botas", "Capa", "Material"] },
  { nome: "Artesanato", subs: ["Arco", "Cajado", "Colar", "Brinco", "Anel", "Bracelete", "Material"] },
  { nome: "Alquimia", subs: ["Grimório", "Orbe", "Poção", "Pergaminho", "Pedra de Mana", "Material"] },
  { nome: "Culinária", subs: ["Comida"] },
];

/** "Armaria / Montante" → { profissao: "Armaria", sub: "Montante" }. Fora da lista do jogo: profissao "". */
export function partesCategoria(categoria: string): { profissao: string; sub: string } {
  const [p = "", ...resto] = categoria.split("/").map((x) => x.trim());
  const prof = PROFISSOES.find((x) => chave(x.nome) === chave(p));
  if (!prof) return { profissao: "", sub: "" };
  const s = resto.join(" / ");
  return { profissao: prof.nome, sub: prof.subs.find((x) => chave(x) === chave(s)) ?? s };
}
export const juntarCategoria = (profissao: string, sub: string) => (profissao ? (sub ? `${profissao} / ${sub}` : profissao) : "");

/** Posição da categoria na ordem do jogo (as fora da lista vão para o fim). */
export function ordemCategoria(categoria: string): [number, number] {
  const { profissao, sub } = partesCategoria(categoria);
  const i = PROFISSOES.findIndex((x) => x.nome === profissao);
  if (i < 0) return [PROFISSOES.length, 0];
  const j = PROFISSOES[i].subs.indexOf(sub);
  return [i, j < 0 ? (sub ? 98 : 99) : j];
}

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

/* ───────── Várias receitas coladas como texto ───────── */

export type ReceitaTexto = Omit<Receita, "id" | "atualizadoEm">;
export type LeituraLote = { receitas: (ReceitaTexto & { linha: number })[]; erros: { linha: number; erro: string }[] };
export const LOTE_MAX = 200;

/** "1.500" / "1 500" / "1500" → 1500. */
const inteiro = (s: string) => {
  const t = s.replace(/[.\s_]/g, "");
  return /^\d{1,10}$/.test(t) ? Number(t) : NaN;
};

/** "Couro x2", "Couro ×2", "2x Couro", "2 Couro", "Couro 2" → { nome, quantidade }. */
function lerMaterial(s: string): Ingrediente | string {
  const t = s.trim().replace(/\s+/g, " ");
  let nome: string | undefined, qtd: string | undefined;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(.+?)\s*[x×*]\s*(\d[\d.]*)$/i))) [, nome, qtd] = m; // Couro x2
  else if ((m = t.match(/^(\d[\d.]*)\s*[x×*]?\s+(.+)$/i))) [, qtd, nome] = m; // 2x Couro / 2 Couro
  else if ((m = t.match(/^(.+?)\s+(\d[\d.]*)$/))) [, nome, qtd] = m; // Couro 2
  if (!nome || !qtd) return `“${t}” sem quantidade (use Material x2)`;
  const quantidade = inteiro(qtd);
  if (!(quantidade >= 1)) return `quantidade inválida em “${t}”`;
  if (nome.trim().length < 2) return `nome de material curto demais em “${t}”`;
  return { nome: nome.trim().slice(0, RECEITA_LIMITES.nome), quantidade: Math.min(quantidade, RECEITA_LIMITES.quantidade) };
}

/**
 * Uma receita por linha, partes separadas por "|":
 *   Espada de Ferro | Lingote de ferro x3, Couro x2 | rende 1 | taxa 500 | categoria Armas | nota texto livre
 * A primeira parte é o item; a parte sem palavra-chave são os materiais (separados por vírgula ou ";").
 * Linhas vazias e começadas por # são ignoradas.
 */
export function lerReceitasTexto(texto: string): LeituraLote {
  const receitas: LeituraLote["receitas"] = [];
  const erros: LeituraLote["erros"] = [];
  const vistas = new Map<string, number>();
  texto.split(/\r?\n/).forEach((bruta, i) => {
    const linha = i + 1;
    const l = bruta.trim();
    if (!l || l.startsWith("#")) return;
    const partes = l.split("|").map((p) => p.trim());
    const produto = partes.shift()!.replace(/\s+/g, " ");
    const r: ReceitaTexto = { produto, rende: 1, taxa: 0, categoria: "", nota: "", ingredientes: [] };
    const falhas: string[] = [];
    if (produto.length < 2) falhas.push("falta o nome do item");
    else if (produto.length > RECEITA_LIMITES.nome) falhas.push("nome do item muito longo");
    for (const p of partes) {
      if (!p) continue;
      const kw = p.match(/^(rende|taxa|categoria|nota)\s*:?\s*(.*)$/i);
      if (kw) {
        const [, k, v] = kw;
        const chaveKw = k.toLowerCase();
        if (chaveKw === "rende" || chaveKw === "taxa") {
          const n = inteiro(v.replace(/kinah/i, ""));
          if (Number.isNaN(n) || (chaveKw === "rende" && n < 1)) falhas.push(`${chaveKw} inválida: “${v}”`);
          else if (chaveKw === "rende") r.rende = Math.min(n, RECEITA_LIMITES.quantidade);
          else r.taxa = Math.min(n, RECEITA_LIMITES.taxa);
        } else if (chaveKw === "categoria") r.categoria = v.trim().slice(0, RECEITA_LIMITES.categoria);
        else r.nota = v.trim().slice(0, RECEITA_LIMITES.nota);
        continue;
      }
      if (r.ingredientes.length) {
        falhas.push(`parte sem palavra-chave repetida: “${p}”`);
        continue;
      }
      for (const pedaco of p.split(/[,;]/)) {
        if (!pedaco.trim()) continue;
        const m = lerMaterial(pedaco);
        if (typeof m === "string") falhas.push(m);
        else if (r.ingredientes.some((x) => chave(x.nome) === chave(m.nome))) falhas.push(`“${m.nome}” aparece duas vezes`);
        else if (chave(m.nome) === chave(produto)) falhas.push("o item não pode ser material dele mesmo");
        else r.ingredientes.push(m);
      }
    }
    if (!r.ingredientes.length && !falhas.length) falhas.push("faltam os materiais");
    if (r.ingredientes.length > RECEITA_LIMITES.ingredientes) falhas.push(`mais de ${RECEITA_LIMITES.ingredientes} materiais`);
    const antes = vistas.get(chave(produto));
    if (antes) falhas.push(`item repetido (já está na linha ${antes})`);
    if (falhas.length) erros.push({ linha, erro: falhas.join("; ") });
    else {
      vistas.set(chave(produto), linha);
      receitas.push({ ...r, linha });
    }
  });
  if (receitas.length > LOTE_MAX) erros.push({ linha: receitas[LOTE_MAX].linha, erro: `no máximo ${LOTE_MAX} receitas por vez; o resto fica de fora` });
  return { receitas: receitas.slice(0, LOTE_MAX), erros };
}
