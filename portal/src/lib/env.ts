import "server-only";
import { z } from "zod";

/** Variáveis de ambiente do servidor. Nada aqui é enviado ao navegador. */
const schema = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  DISCORD_CLIENT_ID: z.string().optional().default(""),
  DISCORD_CLIENT_SECRET: z.string().optional().default(""),
  DISCORD_BOT_TOKEN: z.string().optional().default(""),
  SESSION_SECRET: z.string().optional().default(""),
  SETTINGS_DRIVER: z.enum(["memory", "postgres"]).default("memory"),
  DATABASE_URL: z.string().optional().default(""),
  /** ID do servidor Discord da SpacePonies: só membros dele cadastram personagens. Vazio = qualquer login (desenvolvimento). */
  SPACEPONIES_GUILD_ID: z.string().regex(/^(\d{5,25})?$/).optional().default(""),
  /** "off" desliga a busca de personagens dentro do site (volta a só abrir a busca oficial). */
  AION2_BUSCA_OFICIAL: z.enum(["on", "off"]).optional().default("on"),
  /** Coleta lenta de personagens para o catálogo de itens: "auto" liga só com o PostgreSQL; "off" desliga; "on" força. */
  AION2_COLETA: z.enum(["auto", "on", "off"]).optional().default("auto"),
});

export const env = schema.parse(process.env);

export const oauthConfigured = () => Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.SESSION_SECRET.length >= 32);
