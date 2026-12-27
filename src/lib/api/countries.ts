import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type { ApiEnvelope, CountryIndicators, CountrySummary, HistoricalPoint } from "@/types";

interface MledozeCountryRaw {
  cca2?: string;
  cca3?: string;
  ccn3?: string;
  name?: { common?: string; official?: string };
  capital?: string[];
  region?: string;
  subregion?: string;
  area?: number;
  latlng?: [number, number];
  currencies?: Record<string, { name?: string; symbol?: string }>;
  languages?: Record<string, string>;
  borders?: string[];
  independent?: boolean;
  unMember?: boolean;
  tld?: string[];
}

type WorldBankPopResponse = [
  unknown,
  Array<{ countryiso3code?: string; date?: string; value?: number | null }> | null
];

function normalizeMledozeCountry(
  raw: MledozeCountryRaw,
  popMap: Map<string, number>
): CountrySummary | null {
  if (!raw.cca3 || !raw.cca2 || !raw.name?.common) return null;
  const cca3 = raw.cca3.toUpperCase();
  const cca2 = raw.cca2.toUpperCase();
  const currencies = Object.entries(raw.currencies ?? {}).map(([code, v]) => ({
    code,
    name: v.name ?? code,
    symbol: v.symbol,
  }));
  const languages = Object.values(raw.languages ?? {});
  const lat = Array.isArray(raw.latlng) && typeof raw.latlng[0] === "number" ? raw.latlng[0] : 0;
  const lng = Array.isArray(raw.latlng) && typeof raw.latlng[1] === "number" ? raw.latlng[1] : 0;

  return {
    cca2,
    cca3,
    ccn3: typeof raw.ccn3 === "string" && raw.ccn3.trim() ? raw.ccn3.trim().padStart(3, "0") : undefined,
    name: raw.name.common,
    officialName: raw.name.official ?? raw.name.common,
    capital: raw.capital?.[0] ?? "N/A",
    region: raw.region || "Other",
    subregion: raw.subregion ?? "",
    population: popMap.get(cca3) ?? 0,
    area: typeof raw.area === "number" ? raw.area : 0,
    latlng: [lat, lng],
    flagSvg: `https://flagcdn.com/${cca2.toLowerCase()}.svg`,
    flagPng: `https://flagcdn.com/w320/${cca2.toLowerCase()}.png`,
    currencies,
    languages,
    timezones: [],
    borders: raw.borders ?? [],
    independent: Boolean(raw.independent),
    unMember: Boolean(raw.unMember),
    tld: raw.tld ?? [],
    continents: raw.region ? [raw.region] : [],
  };
}

export async function getAllCountries(): Promise<ApiEnvelope<CountrySummary[]>> {
  const cacheKey = "countries:all:v3";
  const cached = getCached<ApiEnvelope<CountrySummary[]>>(cacheKey);
  if (cached) return cached;

  try {
    const [mledozeRaw, wbPopRaw] = await Promise.all([
      fetchJsonWithTimeout<MledozeCountryRaw[]>(
        "https://raw.githubusercontent.com/mledoze/countries/master/countries.json",
        {},
        10000
      ),
      fetchJsonWithTimeout<WorldBankPopResponse>(
        "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=350",
        {},
        9000
      ).catch(() => null),
    ]);

    if (!Array.isArray(mledozeRaw)) {
      throw new Error("Country dataset returned unexpected format.");
    }

    const popMap = new Map<string, number>();
    let latestYear = "";
    const wbRows = Array.isArray(wbPopRaw) && Array.isArray(wbPopRaw[1]) ? wbPopRaw[1] : [];
    for (const row of wbRows) {
      if (row.countryiso3code && typeof row.value === "number") {
        popMap.set(row.countryiso3code.toUpperCase(), Math.round(row.value));
        if (row.date && row.date > latestYear) latestYear = row.date;
      }
    }

    const list = mledozeRaw
      .map((item) => normalizeMledozeCountry(item, popMap))
      .filter((c): c is CountrySummary => c !== null)
      .sort((a, b) => b.population - a.population);

    const envelope: ApiEnvelope<CountrySummary[]> = {
      data: list,
      meta: {
        status: "LIVE",
        source: `World Bank (${latestYear || "Latest"}) & Open Country Profiles`,
        sourceUrl: "https://data.worldbank.org",
        fetchedAt: new Date().toISOString(),
        note: `${list.length} countries and territories merged with official World Bank population data.`,
      },
    };
    setCached(cacheKey, envelope, 60 * 60 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "World Bank & Country Profiles",
        sourceUrl: "https://data.worldbank.org",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Failed to load countries dataset.",
      },
    };
  }
}

export async function getCountryByCode(code: string): Promise<ApiEnvelope<CountrySummary | null>> {
  const normalized = code.trim().toUpperCase();
  const all = await getAllCountries();
  const found =
    all.data.find((c) => c.cca3 === normalized || c.cca2 === normalized) ?? null;

  return {
    data: found,
    meta: found
      ? all.meta
      : {
          ...all.meta,
          status: "UNAVAILABLE",
          note: `No country found for ISO code ${normalized}.`,
        },
  };
}

type WorldBankResponse = [unknown, Array<{ date: string; value: number | null }> | null];

async function fetchWorldBankSeries(code: string, indicator: string): Promise<HistoricalPoint[]> {
  const url = `https://api.worldbank.org/v2/country/${encodeURIComponent(code)}/indicator/${encodeURIComponent(indicator)}?format=json&per_page=30&mrv=20`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const json = await fetchJsonWithTimeout<WorldBankResponse>(url, {}, 14000);
      const rows = Array.isArray(json) && Array.isArray(json[1]) ? json[1] : [];
      return rows
        .map((r) => ({
          year: Number(r.date),
          value: typeof r.value === "number" ? r.value : null,
        }))
        .filter((p) => Number.isFinite(p.year) && p.value !== null)
        .sort((a, b) => a.year - b.year);
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  return [];
}

export async function getCountryIndicators(code: string): Promise<ApiEnvelope<CountryIndicators>> {
  const normalized = code.trim().toUpperCase();
  const cacheKey = `wb:${normalized}`;
  const cached = getCached<ApiEnvelope<CountryIndicators>>(cacheKey);
  if (cached) return cached;

  const [gdpUsd, gdpPerCapita, populationHistory, co2PerCapita, internetUsersPct, lifeExpectancy] =
    await Promise.all([
      fetchWorldBankSeries(normalized, "NY.GDP.MKTP.CD"),
      fetchWorldBankSeries(normalized, "NY.GDP.PCAP.CD"),
      fetchWorldBankSeries(normalized, "SP.POP.TOTL"),
      fetchWorldBankSeries(normalized, "EN.GHG.CO2.PC.CE.AR5"),
      fetchWorldBankSeries(normalized, "IT.NET.USER.ZS"),
      fetchWorldBankSeries(normalized, "SP.DYN.LE00.IN"),
    ]);

  const hasAny =
    gdpUsd.length > 0 ||
    gdpPerCapita.length > 0 ||
    populationHistory.length > 0 ||
    internetUsersPct.length > 0 ||
    lifeExpectancy.length > 0 ||
    co2PerCapita.length > 0;

  const envelope: ApiEnvelope<CountryIndicators> = {
    data: {
      code: normalized,
      gdpUsd,
      gdpPerCapita,
      populationHistory,
      co2PerCapita,
      internetUsersPct,
      lifeExpectancy,
    },
    meta: {
      status: hasAny ? "HISTORICAL" : "UNAVAILABLE",
      source: "World Bank Indicators API v2",
      sourceUrl: "https://data.worldbank.org",
      fetchedAt: new Date().toISOString(),
      note: hasAny
        ? "Official annual World Bank historical series (latest reported years)."
        : "No World Bank series returned for this country code.",
    },
  };
  if (hasAny) {
    setCached(cacheKey, envelope, 60 * 60 * 1000);
  }
  return envelope;
}
