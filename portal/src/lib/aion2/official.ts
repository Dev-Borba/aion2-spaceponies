import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { NOME_MAX, REGIOES } from "@/lib/aion2/character-search";

/**
 * Busca de personagens dentro do site, lendo a busca oficial do AION 2.
 * Atenção: os termos de uso da NCSOFT não autorizam essa leitura. O dono do site decidiu usar
 * mesmo assim; por isso tudo aqui é pouco e devagar: cache, limite de chamadas e AION2_BUSCA_OFICIAL=off
 * para desligar na hora (o site volta a só abrir a busca oficial).
 */

export const BUSCA = "https://api-search.plaync.com/aion2global/search/v2/character";
export const SITE = "https://aion2.plaync.com";
const IMAGENS = "https://profileimg.plaync.com";
const ICONES = "https://assets.playnccdn.com/";
const UA = "Mozilla/5.0 (compatible; MabelPortal/1.0)";

export const buscaLigada = () => env.AION2_BUSCA_OFICIAL !== "off";

/* ───────── Entradas ───────── */

export type Regiao = (typeof REGIOES)[number][0];
const codigos = new Set<string>(REGIOES.map(([v]) => v));

export function lerRegiao(v: string | null | undefined): Regiao {
  return (v && codigos.has(v) ? v : "la") as Regiao;
}
export function lerNome(v: string | null | undefined) {
  const nome = String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!nome || nome.length > NOME_MAX) throw new HttpError(422, `Digite o nome do personagem (até ${NOME_MAX} caracteres).`);
  return nome;
}
export function lerServidor(v: string) {
  if (!/^\d{1,6}$/.test(v)) throw new HttpError(404, "Personagem não encontrado.");
  return v;
}
/** Filtros da busca: raça 1 (Elyos) ou 2 (Asmodianos) e um servidor; sem filtro, busca nos dois lados e em todos os servidores. */
export type FiltroBusca = { raca?: 1 | 2; serverId?: string };
export function lerFiltro(raca: string | null | undefined, servidor: string | null | undefined): FiltroBusca {
  const f: FiltroBusca = {};
  if (raca === "1" || raca === "2") f.raca = Number(raca) as 1 | 2;
  if (servidor && /^\d{3,6}$/.test(servidor)) f.serverId = servidor;
  return f;
}
/** O id vem codificado na busca ("%3D") e sem codificar na ficha ("="): guardamos sem codificar. */
export function lerPersonagemId(v: string) {
  let id = v;
  try {
    for (let i = 0; i < 2 && id.includes("%"); i++) id = decodeURIComponent(id);
  } catch {
    throw new HttpError(404, "Personagem não encontrado.");
  }
  if (!/^[A-Za-z0-9_\-=]{10,120}$/.test(id)) throw new HttpError(404, "Personagem não encontrado.");
  return id;
}

/* ───────── Chamadas, com cache e limite ───────── */

type Item = { at: number; ttl: number; valor: Promise<unknown> };
const g = globalThis as unknown as { __aion2Cache?: Map<string, Item>; __aion2Chamadas?: number[] };
const cache = (g.__aion2Cache ??= new Map());
const chamadas = (g.__aion2Chamadas ??= []);
const MAX_CACHE = 600;
// No máximo 20 chamadas à busca oficial a cada 10 segundos, somando todo mundo.
const JANELA_MS = 10_000;
const MAX_CHAMADAS = 20;

function podeChamar() {
  const agora = Date.now();
  while (chamadas.length && chamadas[0] < agora - JANELA_MS) chamadas.shift();
  if (chamadas.length >= MAX_CHAMADAS) return false;
  chamadas.push(agora);
  return true;
}

/** Chamada ao site oficial, dentro do limite geral. ttlMs 0 = sem guardar no cache (usado pela coleta de itens). */
export async function oficial<T>(url: string, ttlMs: number): Promise<T> {
  if (!buscaLigada()) throw new HttpError(503, "A busca de personagens no site está desligada.");
  const item = ttlMs > 0 ? cache.get(url) : undefined;
  if (item && Date.now() - item.at < item.ttl) return item.valor as Promise<T>;
  if (!podeChamar()) throw new HttpError(429, "Muita gente pesquisando agora. Tente de novo em alguns segundos.");

  const valor = fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(8_000), cache: "no-store" })
    .then(async (r) => {
      if (r.status === 404) throw new HttpError(404, "Personagem não encontrado.");
      if (!r.ok) throw new HttpError(502, "A busca oficial não respondeu. Tente de novo em instantes.");
      return r.json();
    })
    .catch((e) => {
      cache.delete(url);
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, "A busca oficial não respondeu. Tente de novo em instantes.");
    });

  if (ttlMs <= 0) return valor as Promise<T>;
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
  cache.set(url, { at: Date.now(), ttl: ttlMs, valor });
  return valor as Promise<T>;
}

/* ───────── Formas que o site usa ───────── */

export const texto = (v: unknown, max = 120) => (typeof v === "string" ? v.replace(/<[^>]*>/g, "").trim().slice(0, max) : "");
export const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const icone = (v: unknown) => (typeof v === "string" && v.startsWith(ICONES) ? v : null);
export const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const RACAS: Record<number, string> = { 1: "Elyos", 2: "Asmodiano" };

export type PersonagemResumo = { id: string; nome: string; nivel: number | null; classe: string; raca: string; servidor: string; serverId: string; imagem: string | null };
export type Busca = { total: number; paginas: number; pagina: number; lista: PersonagemResumo[] };

export async function classesPorPc(regiao: Regiao) {
  const d = await oficial<{ pcDataList?: unknown }>(`${SITE}/pt-br/api/gameinfo/pcdata?lang=pt-BR&region=${regiao}`, 24 * 3600_000);
  return new Map(lista(d.pcDataList).map((p) => [numero(p.id), texto(p.classText, 40)]));
}

export type Servidor = { id: string; nome: string; raca: 1 | 2 };

/** Servidores da região, dos dois lados (lista oficial do jogo). */
export async function servidoresDaRegiao(regiao: Regiao): Promise<Servidor[]> {
  const d = await oficial<{ serverList?: unknown }>(`${SITE}/pt-br/api/gameinfo/servers?lang=pt-BR&region=${regiao}`, 24 * 3600_000);
  return lista(d.serverList)
    .flatMap((s) => {
      const id = numero(s.serverId);
      const raca = numero(s.raceId);
      const nome = texto(s.serverName, 40);
      return id && nome && (raca === 1 || raca === 2) ? [{ id: String(id), nome, raca: raca as 1 | 2 }] : [];
    })
    .sort((a, b) => a.raca - b.raca || a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function buscarPersonagens(nome: string, regiao: Regiao, pagina = 1, filtro: FiltroBusca = {}): Promise<Busca> {
  const p = Math.min(Math.max(1, Math.trunc(pagina) || 1), 50);
  const q = new URLSearchParams({ keyword: nome, serverId: filtro.serverId ?? "", page: String(p), size: "30", region: regiao, localeInfo: "pt-BR" });
  if (filtro.raca) q.set("race", String(filtro.raca));
  const [d, classes] = await Promise.all([oficial<Record<string, unknown>>(`${BUSCA}?${q}`, 10 * 60_000), classesPorPc(regiao).catch(() => new Map())]);
  const pag = obj(d.pagination);
  return {
    total: numero(pag.total) ?? 0,
    paginas: numero(pag.endPage) ?? 1,
    pagina: p,
    lista: lista(d.list).flatMap((c) => {
      const serverId = String(numero(c.serverId) ?? "");
      let id: string;
      try {
        id = lerPersonagemId(String(c.characterId ?? ""));
      } catch {
        return [];
      }
      const img = typeof c.profileImageUrl === "string" && c.profileImageUrl.startsWith("/game_profile_images/") ? IMAGENS + c.profileImageUrl : null;
      return [{ id, nome: texto(c.name, 40), nivel: numero(c.level), classe: classes.get(numero(c.pcId)) ?? "", raca: RACAS[numero(c.race) ?? 0] ?? "", servidor: texto(c.serverName, 40), serverId, imagem: img }];
    }),
  };
}

export const SLOTS: Record<string, string> = {
  MainHand: "Arma", SubHand: "Mão secundária", Helmet: "Elmo", Shoulder: "Ombreiras", Torso: "Peitoral", Pants: "Calças",
  Gloves: "Luvas", Boots: "Botas", Cape: "Capa", Belt: "Cinto", Necklace: "Colar", Amulet: "Amuleto",
  Earring1: "Brinco", Earring2: "Brinco", Ring1: "Anel", Ring2: "Anel", Bracelet1: "Bracelete", Bracelet2: "Bracelete",
  Rune1: "Runa", Rune2: "Runa", Arcana1: "Arcana", Arcana2: "Arcana", Arcana3: "Arcana", Arcana4: "Arcana", Arcana5: "Arcana",
};

/** Categoria oficial: Active, Passive ou Dp (o site oficial mostra Dp como "Stigma"). */
export type Habilidade = { id: number; nome: string; categoria: string; icone: string | null; nivelExigido: number | null; nivel: number; aprendida: boolean; equipada: boolean };
export type Equipamento = { nome: string; grau: string; encantamento: number; exceed: number; icone: string | null; slot: string; ordem: number; chave: string; itemId: number | null };
export type Ficha = {
  id: string; serverId: string; regiao: Regiao; linkOficial: string;
  nome: string; nivel: number | null; classe: string; raca: string; genero: string; servidor: string; legiao: string;
  poder: number | null; nivelItem: number | null; imagem: string | null; titulo: { nome: string; grau: string } | null; titulos: { tem: number; total: number } | null;
  atributos: { nome: string; valor: number; efeitos: string[] }[];
  equipamentos: Equipamento[]; aparencia: Equipamento[];
  asa: { nome: string; grau: string; encantamento: number; icone: string | null } | null;
  pet: { nome: string; nivel: number | null; icone: string | null } | null;
  habilidades: { nome: string; nivel: number | null; categoria: string; icone: string | null; equipada: boolean }[];
  /** Todas as habilidades da classe, como o jogo lista (inclusive as que o personagem ainda não aprendeu). */
  catalogo: Habilidade[];
  daevanion: { nome: string; porcentagem: number; icone: string | null }[];
};

export const equip = (e: Record<string, unknown>): Equipamento => {
  const slot = texto(e.slotPosName, 30);
  return { nome: texto(e.name), grau: texto(e.grade, 20), encantamento: numero(e.enchantLevel) ?? 0, exceed: numero(e.exceedLevel) ?? 0, icone: icone(e.icon), slot: SLOTS[slot] ?? "", ordem: numero(e.slotPos) ?? 99, chave: slot, itemId: numero(e.id) };
};

export async function fichaDoPersonagem(regiao: Regiao, serverId: string, personagemId: string): Promise<Ficha> {
  const q = new URLSearchParams({ region: regiao, lang: "pt-BR", characterId: personagemId, serverId });
  const [info, eq] = await Promise.all([
    oficial<Record<string, unknown>>(`${SITE}/api/character/info?${q}`, 15 * 60_000),
    oficial<Record<string, unknown>>(`${SITE}/api/character/equipment?${q}`, 15 * 60_000),
  ]);
  const p = obj(info.profile);
  if (!texto(p.characterName)) throw new HttpError(404, "Personagem não encontrado.");
  const ficha = montarFicha(regiao, serverId, personagemId, info, eq);
  registrarNoCatalogo(ficha);
  return ficha;
}

/** Os itens de toda ficha aberta entram no catálogo do Equipment Planner (no máximo uma vez a cada 30 min por personagem). */
const registrados = ((globalThis as unknown as { __aion2Reg?: Map<string, number> }).__aion2Reg ??= new Map());
function registrarNoCatalogo(f: Ficha) {
  const k = `${f.regiao}/${f.serverId}/${f.id}`;
  if (Date.now() - (registrados.get(k) ?? 0) < 30 * 60_000) return;
  registrados.set(k, Date.now());
  if (registrados.size > 5000) registrados.clear();
  import("@/lib/aion2/itens")
    .then((m) => m.registrarEquipamentos({ regiao: f.regiao, serverId: f.serverId, personagemId: f.id }, f.classe, f.equipamentos))
    .catch((e) => console.error("[itens] registrar ficha", e));
  import("@/lib/aion2/habilidades")
    .then((m) => m.registrarHabilidades({ regiao: f.regiao, serverId: f.serverId, personagemId: f.id }, f.classe, f.nivel, f.catalogo))
    .catch((e) => console.error("[habilidades] registrar ficha", e));
}

function montarFicha(regiao: Regiao, serverId: string, personagemId: string, info: Record<string, unknown>, eq: Record<string, unknown>): Ficha {
  const p = obj(info.profile);
  const stats = lista(obj(info.stat).statList);
  const tit = obj(info.title);
  const e = obj(eq.equipment);
  const pw = obj(eq.petwing);
  const asa = obj(pw.wing);
  const pet = obj(pw.pet);
  const img = typeof p.profileImage === "string" && p.profileImage.startsWith(IMAGENS + "/") ? p.profileImage : null;

  return {
    id: personagemId, serverId, regiao,
    linkOficial: `${SITE}/pt-br/characters/${serverId}/${encodeURIComponent(personagemId)}?region=${regiao}`,
    nome: texto(p.characterName, 40), nivel: numero(p.characterLevel), classe: texto(p.className, 40), raca: texto(p.raceName, 40),
    genero: texto(p.genderName, 20), servidor: texto(p.serverName, 40), legiao: texto(p.regionName, 60),
    poder: numero(p.combatPower),
    nivelItem: numero(stats.find((s) => s.type === "ItemLevel")?.value),
    imagem: img,
    titulo: texto(p.titleName) ? { nome: texto(p.titleName), grau: texto(p.titleGrade, 20) } : null,
    titulos: numero(tit.ownedCount) !== null ? { tem: numero(tit.ownedCount) ?? 0, total: numero(tit.totalCount) ?? 0 } : null,
    atributos: stats
      .filter((s) => s.type !== "ItemLevel" && numero(s.value) !== null)
      .map((s) => ({ nome: texto(s.name, 60), valor: numero(s.value) ?? 0, efeitos: (Array.isArray(s.statSecondList) ? s.statSecondList : []).map((x) => texto(x, 80)).filter(Boolean) })),
    equipamentos: lista(e.equipmentList).map(equip).sort((a, b) => a.ordem - b.ordem),
    aparencia: lista(e.skinList).map(equip).sort((a, b) => a.ordem - b.ordem),
    asa: texto(asa.name) ? { nome: texto(asa.name), grau: texto(asa.grade, 20), encantamento: numero(asa.enchantLevel) ?? 0, icone: icone(asa.icon) } : null,
    pet: texto(pet.name) ? { nome: texto(pet.name), nivel: numero(pet.level), icone: icone(pet.icon) } : null,
    habilidades: lista(obj(eq.skill).skillList)
      .filter((s) => s.acquired === 1)
      .map((s) => ({ nome: texto(s.name), nivel: numero(s.skillLevel), categoria: texto(s.category, 20), icone: icone(s.icon), equipada: s.equip === 1 })),
    catalogo: catalogoDeHabilidades(eq),
    daevanion: lista(obj(info.daevanion).boardList).map((b) => ({ nome: texto(b.name, 40), porcentagem: numero(b.openPercent) ?? 0, icone: icone(b.icon) })),
  };
}

/** Todas as habilidades da classe que vêm na resposta de equipamentos (inclusive as não aprendidas). */
export function catalogoDeHabilidades(eq: Record<string, unknown>): Habilidade[] {
  return lista(obj(eq.skill).skillList).flatMap((s) => {
    const id = numero(s.id);
    const nome = texto(s.name);
    return id && nome
      ? [{ id, nome, categoria: texto(s.category, 20), icone: icone(s.icon), nivelExigido: numero(s.needLevel), nivel: numero(s.skillLevel) ?? 0, aprendida: s.acquired === 1, equipada: s.equip === 1 }]
      : [];
  });
}

/* ───────── Detalhe de um item equipado ───────── */

/** Um atributo do item como o jogo mostra: "valor" é a base e "extra" o que o encantamento soma (0 no +0). */
export type AtributoItem = { nome: string; valor: string; extra: string };
export type ItemDetalhe = {
  nome: string; grau: string; grauNome: string; icone: string | null; nivel: number | null; categoria: string;
  encantamento: number; maxEncantamento: number | null;
  principais: AtributoItem[]; adicionais: AtributoItem[]; pedras: AtributoItem[];
  /** Classes que podem usar, raça e se os atributos adicionais mudam de um item para outro. */
  classes?: string[]; raca?: string; adicionaisVariam?: boolean;
};

const valorTxt = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(v) : texto(v, 24));
const atributos = (v: unknown): AtributoItem[] =>
  lista(v)
    .map((a) => ({ nome: texto(a.name, 60), valor: valorTxt(a.value), extra: valorTxt(a.extra) }))
    .filter((a) => a.nome && a.valor);

/** Detalhe oficial de um item, pelo personagem que o está usando naquele slot, no encantamento pedido. */
export async function detalheOficial(o: { regiao: Regiao; serverId: string; personagemId: string; itemId: number; encantamento: number; slotPos: number; cacheMs: number }): Promise<ItemDetalhe> {
  const q = new URLSearchParams({ id: String(o.itemId), enchantLevel: String(o.encantamento), characterId: o.personagemId, serverId: o.serverId, slotPos: String(o.slotPos), lang: "pt-BR", region: o.regiao });
  const d = await oficial<Record<string, unknown>>(`${SITE}/api/character/equipment/item?${q}`, o.cacheMs);
  if (!texto(d.name)) throw new HttpError(404, "Item não encontrado.");
  return {
    nome: texto(d.name), grau: texto(d.grade, 20), grauNome: texto(d.gradeName, 30), icone: icone(d.icon),
    nivel: numero(d.level), categoria: texto(d.categoryName, 40),
    encantamento: numero(d.enchantLevel) ?? o.encantamento, maxEncantamento: numero(d.maxEnchantLevel),
    principais: atributos(d.mainStats), adicionais: atributos(d.subStats), pedras: atributos(d.magicStoneStat),
    classes: (Array.isArray(d.classNames) ? d.classNames : []).map((c) => texto(c, 40)).filter(Boolean),
    raca: texto(d.raceName, 30), adicionaisVariam: d.subStatRandom === true,
  };
}

/** Atributos de um item que o personagem está usando, no slot dado (o mesmo detalhe da ficha oficial). */
export async function itemDoPersonagem(regiao: Regiao, serverId: string, personagemId: string, slotPos: number): Promise<ItemDetalhe> {
  const ficha = await fichaDoPersonagem(regiao, serverId, personagemId);
  const eq = ficha.equipamentos.find((e) => e.ordem === slotPos);
  if (!eq || eq.itemId === null) throw new HttpError(404, "Nada equipado nesse lugar.");
  return detalheOficial({ regiao, serverId, personagemId, itemId: eq.itemId, encantamento: eq.encantamento, slotPos, cacheMs: 15 * 60_000 });
}

/* ───────── Limite por pessoa ───────── */

const porIp = ((globalThis as unknown as { __aion2Ip?: Map<string, number[]> }).__aion2Ip ??= new Map());
/** Por endereço, a cada minuto: 30 pesquisas e fichas; os itens do comparador têm a sua própria conta. */
export function limitarPorIp(req: Request, balde: "busca" | "item" = "busca", max = 30) {
  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim().slice(0, 64);
  const chave = `${balde}:${ip}`;
  const agora = Date.now();
  const lista = (porIp.get(chave) ?? []).filter((t: number) => t > agora - 60_000);
  if (lista.length >= max) throw new HttpError(429, "Você pesquisou muito rápido. Espere um minuto.");
  lista.push(agora);
  porIp.set(chave, lista);
  if (porIp.size > 5000) porIp.clear();
}
