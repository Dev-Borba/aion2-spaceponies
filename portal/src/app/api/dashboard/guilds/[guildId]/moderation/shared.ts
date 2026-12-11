import "server-only";
import { HttpError } from "@/lib/auth/guard";
import type { RuleSettings } from "@/lib/data/moderation";
import { recursos } from "../role-panels/shared";

/** Confere se os canais/categorias e cargos das exceções são deste servidor. */
export async function conferirExcecoes(guildId: string, s: RuleSettings) {
  const r = await recursos(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais e cargos do servidor. Confira se a MABEL está nele.");
  });
  if (!r) return;
  const canais = new Set([...r.channels, ...r.categories].map((c) => c.id));
  const cargos = new Set(r.roles.map((c) => c.id));
  if (s.exemptChannelIds.some((id) => !canais.has(id))) throw new HttpError(422, "Escolha canais ou categorias deste servidor nas exceções.");
  if (s.exemptRoleIds.some((id) => !cargos.has(id))) throw new HttpError(422, "Escolha cargos deste servidor nas exceções.");
}
