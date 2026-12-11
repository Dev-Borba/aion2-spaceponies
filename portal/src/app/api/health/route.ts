import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ service: "web", status: "ok", time: new Date().toISOString() });
}
