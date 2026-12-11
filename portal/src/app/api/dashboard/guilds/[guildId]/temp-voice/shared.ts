import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { listTempRooms, type TempVoiceSettings } from "@/lib/data/temp-voice";
import { recursos } from "../role-panels/shared";

/** Confere o canal de criar (voz deste servidor, que não seja uma sala temporária) e a categoria. */
export async function conferirSalas(guildId: string, s: TempVoiceSettings) {
  const r = await recursos(guildId).catch(() => {
    throw new HttpError(502, "Não consegui ler os canais do servidor. Confira se a MABEL está nele.");
  });
  if (s.hubChannelId && (await listTempRooms(guildId)).some((x) => x.channelId === s.hubChannelId)) throw new HttpError(422, "Esse canal é uma sala temporária. Escolha outro canal de voz.");
  if (!r) return;
  if (s.hubChannelId && !r.voices.some((v) => v.id === s.hubChannelId)) throw new HttpError(422, "Escolha um canal de voz deste servidor para criar as salas.");
  if (s.categoryId && !r.categories.some((c) => c.id === s.categoryId)) throw new HttpError(422, "Escolha uma categoria deste servidor.");
}
