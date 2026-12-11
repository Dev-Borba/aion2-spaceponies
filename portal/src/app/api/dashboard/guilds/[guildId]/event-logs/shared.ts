import "server-only";
import { HttpError } from "@/lib/auth/guard";
import type { EventLogSettings } from "@/lib/data/event-logs";
import { recursos } from "../role-panels/shared";

/** Confere se todos os canais escolhidos são canais de texto do servidor. */
export async function conferirCanais(guildId: string, s: EventLogSettings) {
  const r = await recursos(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
  });
  if (!r) return;
  const ok = new Set(r.channels.map((c) => c.id));
  for (const id of [s.defaultChannelId, ...s.events.map((e) => e.channelId)]) if (id && !ok.has(id)) throw new HttpError(422, "Escolha canais de texto deste servidor.");
}
