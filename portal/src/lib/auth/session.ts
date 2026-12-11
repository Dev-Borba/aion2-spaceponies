import "server-only";
import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

// Nome diferente do painel do bot (mabel_session), para os dois conviverem no mesmo domínio.
export const SESSION_COOKIE = "mabel_portal_session";
const MAX_AGE = 60 * 60 * 24 * 7;

export interface SessionUser {
  id: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
}

export interface Session {
  user: SessionUser;
  /** Token OAuth2 do usuário (escopos identify + guilds). Criptografado no cookie (A256GCM). */
  accessToken: string;
  expiresAt: number;
}

function key() {
  if (env.SESSION_SECRET.length < 32) throw new Error("SESSION_SECRET ausente ou curto (mín. 32 caracteres)");
  return createHash("sha256").update(env.SESSION_SECRET).digest();
}

export async function sealSession(session: Session) {
  return new EncryptJWT({ ...session })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Math.min(session.expiresAt, Date.now() + MAX_AGE * 1000) / 1000))
    .encrypt(key());
}

export async function openSession(token: string | undefined): Promise<Session | null> {
  if (!token || env.SESSION_SECRET.length < 32) return null;
  try {
    const { payload } = await jwtDecrypt(token, key());
    return payload as unknown as Session;
  } catch {
    return null;
  }
}

export async function getSession() {
  const jar = await cookies();
  return openSession(jar.get(SESSION_COOKIE)?.value);
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
};
