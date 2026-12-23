import { NextRequest, NextResponse } from "next/server";
import { getCountryByCode, getCountryIndicators } from "@/lib/api/countries";
import { getWeatherSnapshot } from "@/lib/api/weather";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  if (!code || !/^[a-zA-Z]{2,3}$/.test(code)) {
    return NextResponse.json({ error: "Invalid country code" }, { status: 400 });
  }

  const countryRes = await getCountryByCode(code);
  if (!countryRes.data) {
    return NextResponse.json(
      { data: null, meta: countryRes.meta },
      { status: 404 }
    );
  }

  const [indicatorsRes, weatherRes] = await Promise.all([
    getCountryIndicators(countryRes.data.cca3),
    getWeatherSnapshot(
      countryRes.data.latlng[0],
      countryRes.data.latlng[1],
      countryRes.data.capital !== "N/A" ? countryRes.data.capital : countryRes.data.name,
      countryRes.data.name
    ),
  ]);

  return NextResponse.json({
    data: {
      country: countryRes.data,
      indicators: indicatorsRes.data,
      weather: weatherRes.data,
    },
    meta: {
      country: countryRes.meta,
      indicators: indicatorsRes.meta,
      weather: weatherRes.meta,
    },
  });
}
