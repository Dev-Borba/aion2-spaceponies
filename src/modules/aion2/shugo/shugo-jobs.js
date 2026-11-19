import { shugoConfig } from '../../../config/shugo.js';
import { syncShugoTimers } from './shugo-source.js';
import { refreshShugoPanel } from './shugo-panel-refresh.js';
import { tickShugoAlerts } from './shugo-alerts.js';

const CYCLE_INTERVAL_MS = 15_000;
const PANEL_INTERVAL_MS = 60_000;
const SYNC_INTERVAL_MS = 30 * 60_000;
const SYNC_RETRY_MS = 5 * 60_000;

const MAX_CONCURRENT_GUILDS = 4;

async function getConfiguredGuilds(db, client) {
  const { rows } = await db.query(
    `
      SELECT
        guild_id,
        BOOL_OR(alerts_enabled) AS alerts_enabled,
        BOOL_OR(panel_enabled) AS panel_enabled
      FROM (
        SELECT
          guild_id,
          TRUE AS alerts_enabled,
          FALSE AS panel_enabled
        FROM shugo_alert_settings
        WHERE enabled = TRUE

        UNION ALL

        SELECT
          guild_id,
          FALSE AS alerts_enabled,
          TRUE AS panel_enabled
        FROM shugo_panels
        WHERE enabled = TRUE
      ) AS configured
      GROUP BY guild_id
      ORDER BY guild_id
    `,
  );

  return rows.filter((row) => {
    if (!/^\d{17,20}$/.test(row.guild_id)) {
      return false;
    }

    const guild = client.guilds.cache.get(row.guild_id);

    return guild && guild.available !== false;
  });
}

export function startShugoJobs({ db, client }) {
  let stopped = false;
  let timer;
  let currentCycle;

  let nextSyncAt = 0;

  // Cada servidor possui seu próprio prazo de atualização.
  const nextPanelAt = new Map();

  async function runForGuilds(guilds, action, label) {
    let nextIndex = 0;

    async function worker() {
      while (!stopped) {
        const index = nextIndex;
        nextIndex += 1;

        if (index >= guilds.length) {
          return;
        }

        const guild = guilds[index];

        try {
          await action(guild);
        } catch (error) {
          console.error(
            `Shugo: falha ${label} • servidor ${guild.guild_id}:`,
            error.name,
            error.message,
          );
        }
      }
    }

    const workerCount = Math.min(
      MAX_CONCURRENT_GUILDS,
      guilds.length,
    );

    await Promise.all(
      Array.from(
        { length: workerCount },
        () => worker(),
      ),
    );
  }

  async function synchronizeSchedule() {
    if (
      !shugoConfig.syncEnabled ||
      Date.now() < nextSyncAt
    ) {
      return;
    }

    try {
      const result = await syncShugoTimers(db);

      nextSyncAt = Date.now() + (
        result.synced
          ? SYNC_INTERVAL_MS
          : SYNC_RETRY_MS
      );

      if (result.synced) {
        console.log('Shugo: cronogramas sincronizados • SA');
      }
    } catch (error) {
      nextSyncAt = Date.now() + SYNC_RETRY_MS;

      console.error(
        'Shugo: falha na sincronização:',
        error.name,
        error.message,
      );
    }
  }

  async function runCycle() {
    if (stopped) return;

    await synchronizeSchedule();

    if (stopped) return;

    const guilds = await getConfiguredGuilds(db, client);

    if (stopped) return;

    const activePanelGuildIds = new Set(
      guilds
        .filter((guild) => guild.panel_enabled)
        .map((guild) => guild.guild_id),
    );

    // Remove prazos de painéis desativados ou inacessíveis.
    for (const guildId of nextPanelAt.keys()) {
      if (!activePanelGuildIds.has(guildId)) {
        nextPanelAt.delete(guildId);
      }
    }

    const alertGuilds = guilds.filter(
      (guild) => guild.alerts_enabled,
    );

    // Prioriza alertas antes das atualizações dos painéis.
    await runForGuilds(
      alertGuilds,
      async (guild) => {
        await tickShugoAlerts(
          db,
          client,
          guild.guild_id,
        );
      },
      'no serviço de alertas',
    );

    if (stopped) return;

    const now = Date.now();

    const panelGuilds = guilds.filter(
      (guild) =>
        guild.panel_enabled &&
        now >= (nextPanelAt.get(guild.guild_id) ?? 0),
    );

    await runForGuilds(
      panelGuilds,
      async (guild) => {
        try {
          await refreshShugoPanel(
            db,
            client,
            guild.guild_id,
          );
        } finally {
          nextPanelAt.set(
            guild.guild_id,
            Date.now() + PANEL_INTERVAL_MS,
          );
        }
      },
      'na atualização do painel',
    );
  }

  function scheduleCycle() {
    if (stopped) return;

    currentCycle = runCycle()
      .catch((error) => {
        console.error(
          'Shugo: falha no agendador:',
          error.name,
          error.message,
        );
      })
      .finally(() => {
        if (!stopped) {
          timer = setTimeout(
            scheduleCycle,
            CYCLE_INTERVAL_MS,
          );
        }
      });
  }

  if (!shugoConfig.syncEnabled) {
    console.log('Shugo: sincronização externa desativada.');
  }

  console.log(
    'Shugo: agendador iniciado para os servidores configurados.',
  );

  scheduleCycle();

  return async function stopShugoJobs() {
    stopped = true;
    clearTimeout(timer);
    await currentCycle;
  };
}