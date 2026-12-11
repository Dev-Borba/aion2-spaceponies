import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Expõe apenas dados públicos do usuário — nunca o token. */
export async function GET() {
  const session = await getSession();
  return NextResponse.json({ user: session ? { id: session.user.id, username: session.user.globalName ?? session.user.username, avatar: session.user.avatar } : null }, { headers: { "Cache-Control": "no-store" } });
}
