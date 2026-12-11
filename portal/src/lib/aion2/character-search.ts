/**
 * Busca de personagens: o site e o /personagem abrem a busca oficial do AION 2 com o nome preenchido.
 * A MABEL não lê os dados dessa busca (os termos da NCSOFT proíbem coleta automática sem autorização).
 * Mesma regra do bot: src/modules/aion2/characters/character-search.js
 */
export const BUSCA_OFICIAL = "https://aion2.plaync.com/pt-br/characters/index";

/** Códigos de região da própria busca oficial. */
export const REGIOES = [
  ["la", "América do Sul"],
  ["naw", "América do Norte - Oeste"],
  ["nae", "América do Norte - Leste"],
  ["eu", "Europa"],
  ["as", "Ásia"],
] as const;
export const NOME_MAX = 40;
