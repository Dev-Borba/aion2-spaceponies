import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { tx } from "@/lib/data/role-panels";
import { ruleActions, ruleTypes, type CaseAction, type CaseState } from "@/lib/data/moderation-types";

/**
 * Moderação (tabelas moderation_rules, moderation_rule_exemptions e moderation_cases do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/moderation-schema.sql, src/db/moderation-case-schema.sql   → tabelas
 *   - src/modules/discord/moderation/moderation-rules.js               → validateModerationSettings
 *   - src/modules/discord/moderation/moderation-warnings.js            → revogar advertência
 *   - src/modules/discord/moderation/moderation-runtime.js             → como o bot aplica as regras
 */

export * from "@/lib/data/moderation-types";

const id = z.string().regex(/^\d{17,20}$/);
const int = z.number().int().nullable();

export const ruleSettings = z.object({
  name: z.string().max(400),
  ruleType: z.enum(ruleTypes.map((t) => t.ruleType) as [string, ...string[]]),
  enabled: z.boolean(),
  action: z.enum(ruleActions.map((a) => a.action) as [string, ...string[]]),
  timeoutSeconds: int,
  messageLimit: int,
  windowSeconds: int,
  mentionLimit: int,
  exemptChannelIds: z.array(id).max(200),
  exemptRoleIds: z.array(id).max(200),
});
export type RuleSettings = z.infer<typeof ruleSettings>;
export const ruleUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), settings: ruleSettings });
export type Rule = RuleSettings & { id: string; revision: number; updatedAt: string };

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

const inteiro = (v: number | null, min: number, max: number, label: string) => {
  if (v === null || !Number.isInteger(v) || v < min || v > max) bad(`${label}: informe um número inteiro entre ${min} e ${max}.`);
};

/** Mesmas regras de validateModerationSettings. */
export function validarRegra(s: RuleSettings, guildId: string): RuleSettings {
  if (/[\u0000\r\n]/.test(s.name)) bad("Informe um nome válido em uma única linha.");
  const name = s.name.trim();
  if (!name || name.length > 100) bad("O nome deve ter entre 1 e 100 caracteres.");
  if (s.action === "timeout") inteiro(s.timeoutSeconds, 60, 2_419_200, "Duração do castigo em segundos");
  else if (s.timeoutSeconds !== null) bad("A duração só vale para o castigo temporário.");
  if (s.ruleType === "message_spam") {
    inteiro(s.messageLimit, 2, 100, "Limite de mensagens");
    inteiro(s.windowSeconds, 1, 300, "Intervalo em segundos");
  } else if (s.messageLimit !== null || s.windowSeconds !== null) bad("Limite de mensagens e intervalo são só da regra de excesso de mensagens.");
  if (s.ruleType === "mention_spam") inteiro(s.mentionLimit, 2, 100, "Limite de menções");
  else if (s.mentionLimit !== null) bad("O limite de menções é só da regra de excesso de menções.");
  for (const [lista, label] of [[s.exemptChannelIds, "canais"], [s.exemptRoleIds, "cargos"]] as const) {
    if (lista.length > 100) bad(`Escolha no máximo 100 exceções de ${label}.`);
    if (new Set(lista).size !== lista.length) bad(`A lista de ${label} tem itens repetidos.`);
  }
  if (s.exemptRoleIds.includes(guildId)) bad("O cargo @everyone não pode ser uma exceção.");
  return { ...s, name, exemptChannelIds: [...s.exemptChannelIds].sort(), exemptRoleIds: [...s.exemptRoleIds].sort() };
}

/* ───────── Regras no banco ───────── */

type RuleRow = {
  id: string; name: string; rule_type: string; enabled: boolean; action: string; timeout_seconds: number | null;
  message_limit: number | null; window_seconds: number | null; mention_limit: number | null; revision: number; updated_at: Date;
  exemptions: { targetType: "channel" | "role"; targetId: string }[];
};

const fromRule = (r: RuleRow): Rule => ({
  id: String(r.id),
  name: r.name,
  ruleType: r.rule_type,
  enabled: r.enabled,
  action: r.action,
  timeoutSeconds: r.timeout_seconds,
  messageLimit: r.message_limit,
  windowSeconds: r.window_seconds,
  mentionLimit: r.mention_limit,
  exemptChannelIds: (r.exemptions ?? []).filter((e) => e.targetType === "channel").map((e) => e.targetId).sort(),
  exemptRoleIds: (r.exemptions ?? []).filter((e) => e.targetType === "role").map((e) => e.targetId).sort(),
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const SELECT_RULE = `
  select r.*, coalesce((
    select jsonb_agg(jsonb_build_object('targetType', e.target_type, 'targetId', e.target_id))
    from moderation_rule_exemptions e where e.guild_id = r.guild_id and e.rule_id = r.id
  ), '[]'::jsonb) as exemptions
  from moderation_rules r`;

const g = globalThis as unknown as {
  __mabelRegras?: Map<string, Rule & { guildId: string }>;
  __mabelRegrasSeq?: number;
  __mabelCasos?: (ModCase & { guildId: string })[];
};
const memRegras = () => (g.__mabelRegras ??= new Map());

const auditRegra = (c: PoolClient, guildId: string, actorId: string, action: string, detail: object) =>
  c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, `moderation.rule.${action}`, JSON.stringify({ ...detail, via: "portal" })]);

async function gravarExcecoes(c: PoolClient, guildId: string, ruleId: string, s: RuleSettings) {
  await c.query("delete from moderation_rule_exemptions where guild_id = $1 and rule_id = $2", [guildId, ruleId]);
  const itens = [...s.exemptChannelIds.map((x) => ({ t: "channel", id: x })), ...s.exemptRoleIds.map((x) => ({ t: "role", id: x }))];
  if (itens.length)
    await c.query(
      `insert into moderation_rule_exemptions (guild_id, rule_id, target_type, target_id)
       select $1, $2, e.t, e.id from jsonb_to_recordset($3::jsonb) as e(t text, id text)`,
      [guildId, ruleId, JSON.stringify(itens)],
    );
}

const conflitoRegra = () => bad("Esta regra foi alterada em outra sessão. Recarregue antes de continuar.", 409);
const naoAchou = () => bad("Regra não encontrada neste servidor.", 404);

export async function listRules(guildId: string): Promise<Rule[]> {
  if (!dbConfigured()) return [...memRegras().values()].filter((r) => r.guildId === guildId);
  const { rows } = await db().query(`${SELECT_RULE} where r.guild_id = $1 order by r.id limit 50`, [guildId]);
  return rows.map(fromRule);
}

export async function createRule(guildId: string, actorId: string, s: RuleSettings): Promise<Rule> {
  if (!dbConfigured()) {
    const novoId = String((g.__mabelRegrasSeq = (g.__mabelRegrasSeq ?? 0) + 1));
    const novo = { ...s, id: novoId, guildId, revision: 1, updatedAt: new Date().toISOString() };
    memRegras().set(novoId, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      `insert into moderation_rules (guild_id, name, rule_type, enabled, action, timeout_seconds, message_limit, window_seconds, mention_limit, created_by, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) returning id::text as id`,
      [guildId, s.name, s.ruleType, s.enabled, s.action, s.timeoutSeconds, s.messageLimit, s.windowSeconds, s.mentionLimit, actorId],
    );
    await gravarExcecoes(c, guildId, rows[0].id, s);
    const criada = fromRule((await c.query(`${SELECT_RULE} where r.guild_id = $1 and r.id = $2`, [guildId, rows[0].id])).rows[0]);
    await auditRegra(c, guildId, actorId, "create", { rule: criada });
    return criada;
  });
}

export async function updateRule(guildId: string, actorId: string, ruleId: string, expectedRevision: number, s: RuleSettings): Promise<Rule> {
  if (!dbConfigured()) {
    const cur = memRegras().get(ruleId);
    if (!cur || cur.guildId !== guildId) return naoAchou();
    if (cur.revision !== expectedRevision) conflitoRegra();
    const next = { ...cur, ...s, revision: cur.revision + 1, updatedAt: new Date().toISOString() };
    memRegras().set(ruleId, next);
    return next;
  }
  return tx(async (c) => {
    const { rows } = await c.query(`${SELECT_RULE} where r.guild_id = $1 and r.id = $2 for update of r`, [guildId, ruleId]);
    if (!rows[0]) naoAchou();
    if (rows[0].revision !== expectedRevision) conflitoRegra();
    const antes = fromRule(rows[0]);
    await c.query(
      `update moderation_rules set name = $3, rule_type = $4, enabled = $5, action = $6, timeout_seconds = $7, message_limit = $8,
         window_seconds = $9, mention_limit = $10, updated_by = $11, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, ruleId, s.name, s.ruleType, s.enabled, s.action, s.timeoutSeconds, s.messageLimit, s.windowSeconds, s.mentionLimit, actorId],
    );
    await gravarExcecoes(c, guildId, ruleId, s);
    const depois = fromRule((await c.query(`${SELECT_RULE} where r.guild_id = $1 and r.id = $2`, [guildId, ruleId])).rows[0]);
    await auditRegra(c, guildId, actorId, "update", { before: antes, after: depois });
    return depois;
  });
}

export async function deleteRule(guildId: string, actorId: string, ruleId: string, expectedRevision: number) {
  if (!dbConfigured()) {
    const cur = memRegras().get(ruleId);
    if (!cur || cur.guildId !== guildId) return naoAchou();
    if (cur.revision !== expectedRevision) conflitoRegra();
    memRegras().delete(ruleId);
    return;
  }
  await tx(async (c) => {
    const { rows } = await c.query(`${SELECT_RULE} where r.guild_id = $1 and r.id = $2 for update of r`, [guildId, ruleId]);
    if (!rows[0]) naoAchou();
    if (rows[0].revision !== expectedRevision) conflitoRegra();
    await c.query("delete from moderation_rules where guild_id = $1 and id = $2", [guildId, ruleId]);
    await auditRegra(c, guildId, actorId, "delete", { rule: fromRule(rows[0]) });
  });
}

/* ───────── Casos ───────── */

export type ModCase = {
  id: string; targetUserId: string; action: CaseAction; reason: string; timeoutSeconds: number | null; state: CaseState; revision: number;
  createdBy: string; createdAt: string; appliedBy: string | null; appliedAt: string | null;
  revokedBy: string | null; revokedAt: string | null; revocationReason: string | null;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
type CaseRow = Record<string, unknown> & { id: string; created_at: Date; applied_at: Date | null; revoked_at: Date | null };
const fromCase = (r: CaseRow): ModCase => ({
  id: String(r.id),
  targetUserId: r.target_user_id as string,
  action: r.action as CaseAction,
  reason: r.reason as string,
  timeoutSeconds: r.timeout_seconds as number | null,
  state: r.state as CaseState,
  revision: r.revision as number,
  createdBy: r.created_by as string,
  createdAt: iso(r.created_at)!,
  appliedBy: r.applied_by as string | null,
  appliedAt: iso(r.applied_at),
  revokedBy: r.revoked_by as string | null,
  revokedAt: iso(r.revoked_at),
  revocationReason: r.revocation_reason as string | null,
});

export const casosFiltro = z.object({
  state: z.enum(["all", "draft", "applied", "revoked"]).default("all"),
  action: z.enum(["all", "warn", "timeout", "kick", "ban", "unban"]).default("all"),
  member: id.nullable().default(null),
  before: z.string().regex(/^[1-9]\d{0,18}$/).nullable().default(null),
});
export type CasosFiltro = z.infer<typeof casosFiltro>;
const PAGINA = 25;

export async function listCases(guildId: string, f: CasosFiltro): Promise<{ cases: ModCase[]; next: string | null }> {
  let lista: ModCase[];
  if (!dbConfigured()) {
    lista = (g.__mabelCasos ?? [])
      .filter((c) => c.guildId === guildId && (f.state === "all" || c.state === f.state) && (f.action === "all" || c.action === f.action) && (!f.member || c.targetUserId === f.member) && (!f.before || BigInt(c.id) < BigInt(f.before)))
      .sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)))
      .slice(0, PAGINA + 1);
  } else {
    const { rows } = await db().query(
      `select * from moderation_cases
        where guild_id = $1 and ($2 = 'all' or state = $2) and ($3 = 'all' or action = $3)
          and ($4::text is null or target_user_id = $4) and ($5::bigint is null or id < $5::bigint)
        order by id desc limit ${PAGINA + 1}`,
      [guildId, f.state, f.action, f.member, f.before],
    );
    lista = rows.map(fromCase);
  }
  const mais = lista.length > PAGINA;
  const cases = lista.slice(0, PAGINA);
  return { cases, next: mais ? cases[cases.length - 1].id : null };
}

export const revogarCaso = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), reason: z.string().max(4000) });

/** Revoga uma advertência aplicada (igual ao /casos revogar). O histórico fica guardado. */
export async function revokeWarning(guildId: string, actorId: string, caseId: string, expectedRevision: number, motivo: string): Promise<ModCase> {
  const reason = motivo.replace(/\r\n?/g, "\n").trim();
  if (!reason || reason.length > 2000 || reason.includes("\0")) bad("O motivo da revogação deve ter entre 1 e 2000 caracteres.");
  const naoAchouCaso = () => bad("Caso não encontrado neste servidor.", 404);
  const validar = (c: Pick<ModCase, "action" | "state" | "revision">) => {
    if (c.action !== "warn" || c.state !== "applied") bad("Só advertências aplicadas podem ser revogadas.");
    if (c.revision !== expectedRevision) bad("Este caso foi alterado. Recarregue antes de revogar.", 409);
  };
  if (!dbConfigured()) {
    const c = (g.__mabelCasos ?? []).find((x) => x.guildId === guildId && x.id === caseId);
    if (!c) return naoAchouCaso();
    validar(c);
    Object.assign(c, { state: "revoked", revokedBy: actorId, revokedAt: new Date().toISOString(), revocationReason: reason, revision: c.revision + 1 });
    return c;
  }
  return tx(async (c) => {
    const { rows } = await c.query("select * from moderation_cases where guild_id = $1 and id = $2 for update", [guildId, caseId]);
    if (!rows[0]) naoAchouCaso();
    validar(fromCase(rows[0]));
    const r = await c.query(
      `update moderation_cases set state = 'revoked', revoked_by = $3, revoked_at = now(), revocation_reason = $4,
         updated_by = $3, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2 returning *`,
      [guildId, caseId, actorId, reason],
    );
    const caso = fromCase(r.rows[0]);
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, "moderation.case.revoke", JSON.stringify({ ...caso, guildId, via: "portal" })]);
    return caso;
  });
}
