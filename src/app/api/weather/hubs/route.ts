import { NextResponse } from "next/server";
import { getGlobalHubWeather } from "@/lib/api/weather";

export async function GET() {
  const envelope = await getGlobalHubWeather();
  return NextResponse.json(envelope);
}
