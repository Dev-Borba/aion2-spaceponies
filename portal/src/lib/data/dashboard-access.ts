import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { accessRoleIds, clearAccessCache, memAcesso } from "@/lib/auth/access";
import { db, dbConfigured } from "@/lib/db";
import { tx } from "@/lib/data/role-panels";

/** Cargos com acesso ao site (tabela dashboard_access_roles, criada pelo bot em src/db/dashboard-access-schema.sql). */

const id = z.string().regex(/^\d{17,20}$/);
export const accessUpdate = z.object({ before: z.array(id).max(50), roleIds: z.array(id).max(25) });

const igual = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

export async function getAccessRoles(guildId: string) {
  clearAccessCache(guildId);
  return accessRoleIds(guildId);
}

/** Troca a lista inteira. `before` é a lista que a pessoa viu: se mudou no meio, devolve 409. */
export async function setAccessRoles(guildId: string, actorId: string, before: string[], roleIds: string[]): Promise<string[]> {
  if (roleIds.includes(guildId)) throw new HttpError(422, "O @everyone não pode ter acesso ao site.");
  if (new Set(roleIds).size !== roleIds.length) throw new HttpError(422, "A lista tem cargos repetidos.");
  const conflito = () => {
    throw new HttpError(409, "Outra pessoa mudou os cargos com acesso enquanto você editava. Recarregue antes de continuar.");
  };
  const novos = [...roleIds].sort();
  if (!dbConfigured()) {
    if (!igual(memAcesso().get(guildId) ?? [], before)) conflito();
    memAcesso().set(guildId, novos);
    return novos;
  }
  await tx(async (c) => {
    // Trava a lista do servidor para duas pessoas não salvarem ao mesmo tempo.
    await c.query("select pg_advisory_xact_lock(hashtext('dashboard_access:' || $1))", [guildId]);
    const atual = (await c.query("select role_id from dashboard_access_roles where guild_id = $1", [guildId])).rows.map((r: { role_id: string }) => r.role_id);
    if (!igual(atual, before)) conflito();
    await c.query("delete from dashboard_access_roles where guild_id = $1", [guildId]);
    if (novos.length) await c.query("insert into dashboard_access_roles (guild_id, role_id, created_by) select $1, unnest($2::text[]), $3", [guildId, novos, actorId]);
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, "dashboard.access.update", JSON.stringify({ before: [...atual].sort(), after: novos, via: "portal" })]);
  });
  clearAccessCache(guildId);
  return novos;
}
