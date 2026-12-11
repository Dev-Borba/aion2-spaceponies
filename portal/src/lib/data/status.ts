import "server-only";
import { env } from "@/lib/env";
import { db, dbConfigured, pingDb } from "@/lib/db";

export type ServiceState = "operational" | "degraded" | "down" | "unknown";
export interface ServiceStatus {
  id: "web" | "bot" | "db";
  name: string;
  state: ServiceState;
  detail: string;
}

/** Status real — nada é inventado: sem integração configurada, o estado é "unknown". */
export async function getServiceStatus(): Promise<ServiceStatus[]> {
  const web: ServiceStatus = { id: "web", name: "Portal (WEB)", state: "operational", detail: "Respondendo normalmente" };

  // O bot sincroniza a agenda a cada 30 min (ou tenta de novo a cada 5): sincronização recente = bot rodando.
  let bot: ServiceStatus = { id: "bot", name: "MABEL (BOT)", state: "unknown", detail: "Sem banco do bot configurado" };
  if (dbConfigured()) {
    try {
      const r = await db().query("select fetched_at from shugo_schedule_cache where region = 'global-sa'");
      if (!r.rowCount) bot = { ...bot, detail: "Bot ainda não sincronizou a agenda" };
      else {
        const mins = Math.round((Date.now() - new Date(r.rows[0].fetched_at).getTime()) / 60_000);
        bot = mins <= 45 ? { ...bot, state: "operational", detail: `Agenda sincronizada há ${mins} min` } : { ...bot, state: mins <= 180 ? "degraded" : "down", detail: `Última sincronização há ${mins} min` };
      }
    } catch {
      bot = { ...bot, state: "down", detail: "Não foi possível ler o banco do bot" };
    }
  }

  let database: ServiceStatus = { id: "db", name: "Banco de dados (DB)", state: "unknown", detail: "Driver em memória (desenvolvimento)" };
  if (dbConfigured()) {
    const ok = await pingDb();
    database = { ...database, state: ok ? "operational" : "down", detail: ok ? "PostgreSQL do bot respondendo" : "Falha ao conectar" };
  }
  return [web, bot, database];
}
