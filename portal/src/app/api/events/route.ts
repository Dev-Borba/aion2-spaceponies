import { NextResponse } from "next/server";
import { getEvents } from "@/lib/data/events";

export const revalidate = 60;

export async function GET() {
  const { events, source } = await getEvents();
  return NextResponse.json({ source, events });
}
