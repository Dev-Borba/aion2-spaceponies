/**
 * Catálogo da moderação, igual ao do bot (src/modules/discord/moderation/moderation-rules.js).
 * Fica separado para a tela poder importar sem puxar código do servidor.
 */

export const ruleTypes = [
  { ruleType: "message_spam", label: "Excesso de mensagens", hint: "Muitas mensagens da mesma pessoa em pouco tempo." },
  { ruleType: "mention_spam", label: "Excesso de menções", hint: "Uma mensagem que menciona muitas pessoas ou cargos de uma vez." },
  { ruleType: "invite_links", label: "Convites para servidores", hint: "Links de convite para outros servidores do Discord." },
  { ruleType: "external_links", label: "Links externos", hint: "Qualquer link para fora do Discord (links de mensagens, anexos e GIFs do Discord não contam)." },
] as const;

export const ruleActions = [
  { action: "delete", label: "Excluir mensagem" },
  { action: "warn", label: "Advertir" },
  { action: "timeout", label: "Excluir e aplicar castigo temporário" },
] as const;

export type RuleType = (typeof ruleTypes)[number]["ruleType"];
export type RuleAction = (typeof ruleActions)[number]["action"];

export const caseActions = { warn: "Advertência", timeout: "Castigo temporário", kick: "Expulsão", ban: "Banimento", unban: "Desbanimento" } as const;
export const caseStates = { draft: "Rascunho", applied: "Aplicado", revoked: "Revogado" } as const;
export type CaseAction = keyof typeof caseActions;
export type CaseState = keyof typeof caseStates;

/** Durações prontas para o castigo (em segundos, entre 1 minuto e 28 dias). */
export const duracoes = [
  { s: 60, label: "1 minuto" },
  { s: 300, label: "5 minutos" },
  { s: 600, label: "10 minutos" },
  { s: 1800, label: "30 minutos" },
  { s: 3600, label: "1 hora" },
  { s: 21600, label: "6 horas" },
  { s: 86400, label: "1 dia" },
  { s: 604800, label: "7 dias" },
  { s: 2419200, label: "28 dias" },
] as const;

export function duracaoTexto(s: number) {
  const pronta = duracoes.find((d) => d.s === s);
  if (pronta) return pronta.label;
  if (s % 86400 === 0) return `${s / 86400} dias`;
  if (s % 3600 === 0) return `${s / 3600} horas`;
  return `${Math.round(s / 60)} minutos`;
}
