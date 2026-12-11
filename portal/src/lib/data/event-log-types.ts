/** Catálogo dos registros do servidor (usado no site e no servidor). Mesma ordem e textos de eventLogTypes do bot (event-logs.js). */

export const grupos = {
  members: "Membros",
  messages: "Mensagens",
  roles: "Cargos",
  channels: "Canais",
  voice: "Voz",
  server: "Servidor",
  emojis: "Emojis",
} as const;

/** Mesma ordem e textos de eventLogTypes (event-logs.js). */
export const eventLogTypes = [
  ["member_join", "Entrada de membros", "members"],
  ["member_leave", "Saída de membros", "members"],
  ["member_ban", "Banimentos", "members"],
  ["member_unban", "Desbanimentos", "members"],
  ["member_kick", "Expulsões de membros", "members"],
  ["member_nickname_update", "Alterações de apelido", "members"],
  ["member_avatar_update", "Alterações de avatar de membros", "members"],
  ["member_roles_update", "Alterações de cargos dos membros", "members"],
  ["member_timeout_add", "Castigos temporários aplicados", "members"],
  ["member_timeout_remove", "Castigos temporários removidos", "members"],
  ["message_edit", "Mensagens editadas", "messages"],
  ["message_delete", "Mensagens excluídas", "messages"],
  ["message_bulk_delete", "Mensagens excluídas em lote", "messages"],
  ["role_create", "Cargos criados", "roles"],
  ["role_update", "Cargos alterados", "roles"],
  ["role_delete", "Cargos excluídos", "roles"],
  ["channel_create", "Canais criados", "channels"],
  ["channel_update", "Canais alterados", "channels"],
  ["channel_delete", "Canais excluídos", "channels"],
  ["voice_join", "Entrada em canais de voz", "voice"],
  ["voice_leave", "Saída de canais de voz", "voice"],
  ["voice_move", "Movimentações entre canais de voz", "voice"],
  ["voice_mute_update", "Alterações de microfone em voz", "voice"],
  ["voice_deaf_update", "Alterações de áudio em voz", "voice"],
  ["guild_update", "Alterações no servidor", "server"],
  ["emoji_create", "Emojis criados", "emojis"],
  ["emoji_update", "Emojis alterados", "emojis"],
  ["emoji_delete", "Emojis excluídos", "emojis"],
].map(([eventType, label, group]) => ({ eventType, label, group: group as keyof typeof grupos }));
