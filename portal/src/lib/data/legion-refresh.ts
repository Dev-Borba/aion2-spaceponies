import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { buscaLigada } from "@/lib/aion2/official";
import { conferirNoJogo } from "@/lib/aion2/legion-sync";
import { charactersRepo, type SyncTarget } from "@/lib/data/characters";

/**
 * Mantém o ranking da legião em dia com o jogo, sem pressa:
 * - ao cadastrar ou editar, o personagem é conferido na hora;
 * - quando alguém abre o ranking, até POR_VEZ personagens atrasados são conferidos depois da resposta,
 *   no máximo uma rodada por minuto. Sem visitas, nada é chamado.
 */

const POR_VEZ = 6;
const INTERVALO_MS = 60_000;
const g = globalThis as unknown as { __legiaoRodando?: boolean; __legiaoUltima?: number };

async function conferir(alvo: SyncTarget) {
  const dados = await conferirNoJogo(alvo);
  await charactersRepo().applySync(alvo.id, dados);
}

/** Confere um personagem agora. Falha de rede ou limite não impede o cadastro: fica para a próxima rodada. */
export async function conferirPersonagem(id: string) {
  if (!buscaLigada()) return;
  try {
    const alvo = await charactersRepo().syncTarget(id);
    if (alvo) await conferir(alvo);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error("[legião] conferir personagem", e);
  }
}

/** Uma rodada de atualização dos personagens atrasados. */
export async function atualizarAtrasados() {
  if (!buscaLigada() || g.__legiaoRodando) return;
  if (g.__legiaoUltima && Date.now() - g.__legiaoUltima < INTERVALO_MS) return;
  g.__legiaoRodando = true;
  g.__legiaoUltima = Date.now();
  try {
    for (const alvo of await charactersRepo().dueForSync(POR_VEZ)) {
      try {
        await conferir(alvo);
      } catch (e) {
        // Limite, busca fora do ar ou desligada: para a rodada e tenta na próxima visita.
        if (e instanceof HttpError) break;
        console.error("[legião] atualizar", e);
      }
    }
  } catch (e) {
    console.error("[legião] rodada", e);
  } finally {
    g.__legiaoRodando = false;
  }
}
