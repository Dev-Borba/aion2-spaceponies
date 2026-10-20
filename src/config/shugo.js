export const shugoConfig = Object.freeze({
  name: 'Shugo.GG',
  siteUrl: 'https://shugo.gg/',
  timersUrl: 'https://shugo.gg/timers.json',

  region: 'global-sa',
  timezone: 'America/Sao_Paulo',

  // Mantido desativado enquanto esclarecemos
  // a permissão de reutilização dos cronogramas.
  syncEnabled: false,

  sourceType: 'community',
});

export const shugoEventNames = Object.freeze({
  rift: '🌀 Fenda Espaço-Temporal',
  'shugo-festival': '🎪 Festival Shugo',
  'dimensional-invasion': '🛡️ Invasão Dimensional',
  'artifact-siege': '🏰 Cerco de Artefatos',
  'siege-bosses': '👹 Chefes do Cerco',
  'guardian-nahma': '🐉 Nahma',
  'watcher-kaira': '👁️ Kaira',
  'daily-reset': '🔄 Reset diário',
  'weekly-reset': '📅 Reset semanal',
});

// Valores iniciais para a configuração de cada evento.
// Depois, os comandos salvarão suas escolhas no banco.
export const shugoAlertDefaults = Object.freeze({
  enabled: false,
  leadMinutes: 10,
  channelId: null,
  roleId: null,
});