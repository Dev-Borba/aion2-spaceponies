import "server-only";
import type { Faction, GameRegion } from "@/content/legion";
import { HttpError } from "@/lib/auth/guard";
import { buscaLigada, buscarPersonagens, fichaDoPersonagem, type Regiao } from "@/lib/aion2/official";

/**
 * Confere no jogo os personagens cadastrados pelos membros (ranking da legião).
 * Usa a mesma leitura da busca oficial de /aion2/personagens, com o mesmo cache, limite e chave
 * AION2_BUSCA_OFICIAL=off. O membro cadastra nome, região e servidor; daqui vêm classe, nível,
 * poder de combate, nível de item, facção e legião.
 */

export const REGIAO_OFICIAL: Record<GameRegion, Regiao> = { SA: "la", NAE: "nae", NAW: "naw", EU: "eu", AS: "as" };

/** Nomes das classes como a ficha oficial em português escreve → slugs do site. */
const CLASSES: Record<string, string> = {
  gladiador: "gladiator",
  templario: "templar",
  assassino: "assassin",
  arqueiro: "ranger",
  mago: "sorcerer",
  espiritualista: "spiritmaster",
  clerigo: "cleric",
  encantador: "chanter",
};

const chave = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const classeDoJogo = (nome: string) => CLASSES[chave(nome)] ?? null;

export type Conferido = {
  officialId: string;
  officialServerId: string;
  name: string;
  server: string;
  faction: Faction | null;
  classSlug: string | null;
  level: number | null;
  combatPower: number | null;
  itemLevel: number | null;
  legion: string | null;
};

export type Alvo = { name: string; region: GameRegion; server: string; officialId: string | null; officialServerId: string | null };

export const caminhoDaFicha = (region: GameRegion, serverId: string, id: string) =>
  `/aion2/personagens/${REGIAO_OFICIAL[region]}/${serverId}/${encodeURIComponent(id)}`;

/**
 * Acha o personagem no jogo e lê a ficha. null = não existe com esse nome nesse servidor.
 * Erros de rede, limite ou chave desligada sobem como HttpError: quem chamou tenta de novo depois.
 */
export async function conferirNoJogo(alvo: Alvo): Promise<Conferido | null> {
  if (!buscaLigada()) throw new HttpError(503, "Busca oficial desligada.");
  const regiao = REGIAO_OFICIAL[alvo.region];

  let faccao: Faction | null = null;
  let id = alvo.officialId;
  let serverId = alvo.officialServerId;

  if (!id || !serverId) {
    const nome = chave(alvo.name);
    const servidor = chave(alvo.server);
    const achados = (await buscarPersonagens(alvo.name, regiao, 1)).lista.filter((c) => chave(c.nome) === nome);
    // Mesmo nome pode existir em vários servidores: só aceita o do servidor cadastrado.
    const certo = achados.find((c) => chave(c.servidor) === servidor);
    if (!certo) return null;
    id = certo.id;
    serverId = certo.serverId;
    faccao = certo.raca === "Elyos" ? "elyos" : certo.raca === "Asmodiano" ? "asmodian" : null;
  }

  let ficha;
  try {
    ficha = await fichaDoPersonagem(regiao, serverId, id);
  } catch (e) {
    // Ficha sumiu (personagem apagado ou renomeado): procura de novo pelo nome.
    if (e instanceof HttpError && e.status === 404 && alvo.officialId) return conferirNoJogo({ ...alvo, officialId: null, officialServerId: null });
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
  // Renomeado: a ficha antiga agora tem outro nome. Não troca o personagem do membro sozinha.
  if (chave(ficha.nome) !== chave(alvo.name)) return alvo.officialId ? conferirNoJogo({ ...alvo, officialId: null, officialServerId: null }) : null;

  if (!faccao) {
    const raca = chave(ficha.raca);
    faccao = raca.startsWith("ely") ? "elyos" : raca.startsWith("asmo") ? "asmodian" : null;
  }

  return {
    officialId: id,
    officialServerId: serverId,
    name: ficha.nome.slice(0, 24) || alvo.name,
    server: ficha.servidor.slice(0, 32) || alvo.server,
    faction: faccao,
    classSlug: classeDoJogo(ficha.classe),
    level: ficha.nivel !== null && ficha.nivel >= 1 && ficha.nivel <= 99 ? ficha.nivel : null,
    combatPower: ficha.poder !== null && ficha.poder >= 0 && ficha.poder <= 10_000_000 ? Math.round(ficha.poder) : null,
    itemLevel: ficha.nivelItem !== null && ficha.nivelItem >= 0 ? Math.round(ficha.nivelItem) : null,
    legion: ficha.legiao || null,
  };
}
