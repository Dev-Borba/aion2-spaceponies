export const shugoConfig = Object.freeze({
  name: 'Shugo.GG',
  siteUrl: 'https://shugo.gg/',
  timersUrl: 'https://shugo.gg/timers.json',

  region: 'global-sa',
  timezone: 'America/Sao_Paulo',

  // Consulta o arquivo JSON público publicado pelo site.
  syncEnabled: true,

  // Horários comunitários: não confirmam eventos dentro do jogo.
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

export const shugoAlertDefaults = Object.freeze({
  enabled: false,
  leadMinutes: 10,
  channelId: null,
  roleId: null,
});