import { NextRequest, NextResponse } from "next/server";
import { getAllCountries } from "@/lib/api/countries";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim().toLowerCase() ?? "";
  const region = searchParams.get("region")?.trim() ?? "";

  const envelope = await getAllCountries();
  let list = envelope.data;

  if (region && region !== "All") {
    list = list.filter((c) => c.region.toLowerCase() === region.toLowerCase());
  }
  if (query) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.officialName.toLowerCase().includes(query) ||
        c.capital.toLowerCase().includes(query) ||
        c.cca2.toLowerCase().includes(query) ||
        c.cca3.toLowerCase().includes(query)
    );
  }

  return NextResponse.json({
    data: list,
    meta: envelope.meta,
  });
}
