/**
 * Painel fixo das salas de voz, publicado pelo site.
 * Os IDs dos botões são os mesmos do bot — não altere sem alterar o bot:
 *   - src/modules/discord/temp-voice/temp-voice-panel.js     → botões de controle
 *   - src/modules/discord/temp-voice/temp-voice-controls.js  → o que cada botão faz
 */

const B = (custom_id: string, label: string, emoji: string, style = 2) => ({ type: 2, style, custom_id, label, emoji: { name: emoji } });

/** `hubChannelId` null = salas dinâmicas (sem canal de criar). */
export function painelFixo(configId: string, hubChannelId: string | null) {
  const como = hubChannelId
    ? `Clique em **Criar sala** ou entre em <#${hubChannelId}> para ganhar uma sala só sua. Ela some quando ficar vazia.\n\n`
    : "Sempre tem uma sala vazia esperando: clique em **Criar sala** para ir até ela. Quem entra primeiro vira o dono.\n\n";
  return {
    embeds: [
      {
        color: 0x5865f2,
        title: "🎙️ Salas de voz",
        description:
          como +
          "Os outros botões mexem na sala que é sua (ou em que você está). Também dá para usar o comando **/sala**.\n" +
          "🔒 Trancar · 🙈 Esconder · ✏️ Nome · 👥 Limite · ✅ Permitir · ⛔ Bloquear · 👑 Pegar a sala se o dono saiu",
      },
    ],
    components: [
      { type: 1, components: [B(`mabel:voz:criar:${configId}`, "Criar sala", "➕", 3)] },
      {
        type: 1,
        components: [B("mabel:voz:trancar", "Trancar", "🔒"), B("mabel:voz:destrancar", "Destrancar", "🔓"), B("mabel:voz:esconder", "Esconder", "🙈"), B("mabel:voz:mostrar", "Mostrar", "👀")],
      },
      {
        type: 1,
        components: [B("mabel:voz:nome", "Nome", "✏️"), B("mabel:voz:limite", "Limite", "👥"), B("mabel:voz:permitir", "Permitir", "✅"), B("mabel:voz:bloquear", "Bloquear", "⛔")],
      },
      { type: 1, components: [B("mabel:voz:pegar", "Pegar sala", "👑"), B("mabel:voz:info", "Info", "ℹ️")] },
    ],
    allowed_mentions: { parse: [] },
  };
}
