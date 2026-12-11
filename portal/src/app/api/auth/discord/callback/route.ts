import { NextResponse, type NextRequest } from "next/server";
import { avatarUrl, exchangeCode, fetchUser } from "@/lib/auth/discord";
import { SESSION_COOKIE, sealSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = env.NEXT_PUBLIC_SITE_URL;
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expected = req.cookies.get("mabel_portal_oauth")?.value;

  if (!code || !state || !expected || state !== expected) {
    return NextResponse.redirect(new URL("/login?error=state", base));
  }
  try {
    const token = await exchangeCode(code);
    const user = await fetchUser(token.access_token);
    const sealed = await sealSession({
      user: { id: user.id, username: user.username, globalName: user.global_name, avatar: avatarUrl(user) },
      accessToken: token.access_token,
      expiresAt: Date.now() + token.expires_in * 1000,
    });
    const res = NextResponse.redirect(new URL("/dashboard", base));
    res.cookies.set(SESSION_COOKIE, sealed, sessionCookieOptions);
    res.cookies.delete("mabel_portal_oauth");
    return res;
  } catch (e) {
    console.error("[auth] callback", e instanceof Error ? e.message : e);
    return NextResponse.redirect(new URL("/login?error=oauth", base));
  }
}
