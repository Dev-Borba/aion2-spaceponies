// Botões do painel das salas de voz. O site monta o painel fixo com os
// mesmos IDs (portal/src/lib/data/temp-voice-panel.ts) — mude os dois juntos.
//
//   mabel:voz:<ação>                 controles da sala de quem clicou
//   mabel:voz:criar:<id da config>   cria uma sala
//   mabel:voz-modal:<nome|limite>:<canal>
//   mabel:voz-sel:<permitir|bloquear>:<canal>

const B = (custom_id, label, emoji, style = 2) => ({ type: 2, style, custom_id, label, emoji: { name: emoji } });

export const CONTROLES = [
  {
    type: 1,
    components: [
      B('mabel:voz:trancar', 'Trancar', '🔒'),
      B('mabel:voz:destrancar', 'Destrancar', '🔓'),
      B('mabel:voz:esconder', 'Esconder', '🙈'),
      B('mabel:voz:mostrar', 'Mostrar', '👀'),
    ],
  },
  {
    type: 1,
    components: [
      B('mabel:voz:nome', 'Nome', '✏️'),
      B('mabel:voz:limite', 'Limite', '👥'),
      B('mabel:voz:permitir', 'Permitir', '✅'),
      B('mabel:voz:bloquear', 'Bloquear', '⛔'),
    ],
  },
  {
    type: 1,
    components: [
      B('mabel:voz:pegar', 'Pegar sala', '👑'),
      B('mabel:voz:info', 'Info', 'ℹ️'),
    ],
  },
];

/** Mensagem mandada no chat de cada sala criada. */
export function painelDaSala(ownerId) {
  return {
    embeds: [
      {
        color: 0x5865f2,
        title: '🎙️ Controles da sala',
        description:
          `Dono: <@${ownerId}>\n` +
          'Use os botões abaixo ou o comando **/sala**. ' +
          'Se o dono sair, quem estiver na sala pode clicar em **Pegar sala**.',
      },
    ],
    components: CONTROLES,
    allowedMentions: { parse: [] },
  };
}
