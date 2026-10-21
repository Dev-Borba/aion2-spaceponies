import { shugoConfig } from '../config/shugo.js';
import { syncShugoTimers } from './shugo-source.js';
import { refreshShugoPanel } from './shugo-panel-refresh.js';
import { tickShugoAlerts } from './shugo-alerts.js';

const CYCLE_INTERVAL_MS = 15_000;
const PANEL_INTERVAL_MS = 60_000;
const SYNC_INTERVAL_MS = 30 * 60_000;
const SYNC_RETRY_MS = 5 * 60_000;

export function startShugoJobs({ db, client, guildId }) {
  let stopped = false;
  let timer;
  let currentCycle;

  let nextSyncAt = 0;
  let nextPanelAt = 0;

  async function runCycle() {
    if (stopped) return;

    if (shugoConfig.syncEnabled && Date.now() >= nextSyncAt) {
      try {
        const result = await syncShugoTimers(db);

        nextSyncAt = Date.now() + (
          result.synced ? SYNC_INTERVAL_MS : SYNC_RETRY_MS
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

    if (stopped) return;

    try {
      await tickShugoAlerts(db, client, guildId);
    } catch (error) {
      console.error(
        'Shugo: falha no serviço de alertas:',
        error.name,
        error.message,
      );
    }

    if (stopped) return;

    if (Date.now() >= nextPanelAt) {
      try {
        await refreshShugoPanel(db, client, guildId);
      } catch (error) {
        console.error(
          'Shugo: falha na atualização do painel:',
          error.name,
          error.message,
        );
      } finally {
        nextPanelAt = Date.now() + PANEL_INTERVAL_MS;
      }
    }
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
          timer = setTimeout(scheduleCycle, CYCLE_INTERVAL_MS);
        }
      });
  }

  if (!shugoConfig.syncEnabled) {
    console.log('Shugo: sincronização externa desativada.');
  }

  scheduleCycle();

  return async function stopShugoJobs() {
    stopped = true;
    clearTimeout(timer);
    await currentCycle;
  };
}