import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/auth/discord";
import { env, oauthConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!oauthConfigured()) return NextResponse.redirect(new URL("/login?error=config", env.NEXT_PUBLIC_SITE_URL));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("mabel_portal_oauth", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
