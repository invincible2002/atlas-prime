import { WEATHER_HUB_CITIES } from "@/constants/globe";
import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import { aqiCategory, weatherCodeToLabel } from "@/lib/utilities/format";
import type { ApiEnvelope, GlobalHubWeather, WeatherSnapshot } from "@/types";

interface OpenMeteoForecastRaw {
  latitude: number;
  longitude: number;
  timezone: string;
  utc_offset_seconds?: number;
  elevation?: number;
  current?: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    precipitation: number;
    weather_code: number;
    cloud_cover: number;
    surface_pressure: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
    sunrise?: string[];
    sunset?: string[];
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
    wind_speed_10m: number[];
    surface_pressure: number[];
  };
}

interface OpenMeteoAqRaw {
  current?: {
    us_aqi?: number;
    pm2_5?: number;
    pm10?: number;
    ozone?: number;
    nitrogen_dioxide?: number;
  };
}

interface GeocodingRaw {
  results?: Array<{
    id: number;
    name: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
  }>;
}

export async function searchLocations(query: string) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const raw = await fetchJsonWithTimeout<GeocodingRaw>(url, {}, 7000);
  return (raw.results ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    country: r.country ?? "",
    admin1: r.admin1 ?? "",
    lat: r.latitude,
    lng: r.longitude,
    timezone: r.timezone ?? "UTC",
  }));
}

export async function getWeatherSnapshot(
  lat: number,
  lng: number,
  locationName: string,
  country?: string
): Promise<ApiEnvelope<WeatherSnapshot | null>> {
  const cacheKey = `weather:${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const cached = getCached<ApiEnvelope<WeatherSnapshot | null>>(cacheKey);
  if (cached) return cached;

  try {
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m` +
      `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset` +
      `&timezone=auto&forecast_days=7`;

    const aqUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}` +
      `&current=us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto`;

    const [forecast, aqResult] = await Promise.all([
      fetchJsonWithTimeout<OpenMeteoForecastRaw>(forecastUrl, {}, 9000),
      fetchJsonWithTimeout<OpenMeteoAqRaw>(aqUrl, {}, 7000).catch(() => null),
    ]);

    if (!forecast.current) {
      throw new Error("Open-Meteo returned no current conditions.");
    }

    const c = forecast.current;
    const daily = (forecast.daily?.time ?? []).map((date, idx) => {
      const code = forecast.daily?.weather_code?.[idx] ?? 0;
      return {
        date,
        tempMaxC: forecast.daily?.temperature_2m_max?.[idx] ?? 0,
        tempMinC: forecast.daily?.temperature_2m_min?.[idx] ?? 0,
        precipitationProbPct: forecast.daily?.precipitation_probability_max?.[idx] ?? 0,
        windMaxKmh: forecast.daily?.wind_speed_10m_max?.[idx] ?? 0,
        weatherCode: code,
        condition: weatherCodeToLabel(code),
        sunrise: forecast.daily?.sunrise?.[idx],
        sunset: forecast.daily?.sunset?.[idx],
      };
    });

    const hourly = (forecast.hourly?.time ?? []).slice(0, 24).map((time, idx) => ({
      time,
      temperatureC: forecast.hourly?.temperature_2m?.[idx] ?? 0,
      humidityPct: forecast.hourly?.relative_humidity_2m?.[idx] ?? 0,
      windSpeedKmh: forecast.hourly?.wind_speed_10m?.[idx] ?? 0,
      pressureHpa: forecast.hourly?.surface_pressure?.[idx] ?? 0,
    }));

    const usAqi = aqResult?.current?.us_aqi ?? null;

    const snapshot: WeatherSnapshot = {
      locationName,
      country,
      lat: forecast.latitude,
      lng: forecast.longitude,
      timezone: forecast.timezone,
      utcOffsetSeconds: forecast.utc_offset_seconds,
      elevationM: forecast.elevation,
      current: {
        temperatureC: c.temperature_2m,
        apparentTemperatureC: c.apparent_temperature,
        humidityPct: c.relative_humidity_2m,
        windSpeedKmh: c.wind_speed_10m,
        windDirectionDeg: c.wind_direction_10m,
        pressureHpa: c.surface_pressure,
        cloudCoverPct: c.cloud_cover,
        precipitationMm: c.precipitation,
        weatherCode: c.weather_code,
        condition: weatherCodeToLabel(c.weather_code),
        isDay: c.is_day === 1,
        observedAt: c.time,
      },
      daily,
      hourly,
      airQuality: aqResult?.current
        ? {
            usAqi,
            pm25: aqResult.current.pm2_5 ?? null,
            pm10: aqResult.current.pm10 ?? null,
            ozone: aqResult.current.ozone ?? null,
            nitrogenDioxide: aqResult.current.nitrogen_dioxide ?? null,
            category: aqiCategory(usAqi),
          }
        : undefined,
    };

    const envelope: ApiEnvelope<WeatherSnapshot | null> = {
      data: snapshot,
      meta: {
        status: "LIVE",
        source: "Open-Meteo Forecast & Air Quality",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: "Real-time meteorological observation & 7-day forecast model.",
      },
    };
    setCached(cacheKey, envelope, 10 * 60 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: null,
      meta: {
        status: "UNAVAILABLE",
        source: "Open-Meteo Forecast & Air Quality",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Weather API request failed or rate-limited.",
      },
    };
  }
}

let lastGoodHubsEnvelope: ApiEnvelope<GlobalHubWeather[]> | null = null;

async function fetchWeatherChunk(
  cities: typeof WEATHER_HUB_CITIES
): Promise<GlobalHubWeather[]> {
  const lats = cities.map((h) => h.lat.toFixed(4)).join(",");
  const lngs = cities.map((h) => h.lng.toFixed(4)).join(",");

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m` +
    `&timezone=auto`;

  const aqUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}` +
    `&current=us_aqi,pm2_5&timezone=auto`;

  const [rawForecast, rawAq] = await Promise.all([
    fetchJsonWithTimeout<OpenMeteoForecastRaw[] | OpenMeteoForecastRaw>(forecastUrl, { cache: "no-store" }, 10000),
    fetchJsonWithTimeout<OpenMeteoAqRaw[] | OpenMeteoAqRaw>(aqUrl, { cache: "no-store" }, 8000).catch(() => null),
  ]);

  const forecasts = Array.isArray(rawForecast) ? rawForecast : [rawForecast];
  const aqList = rawAq ? (Array.isArray(rawAq) ? rawAq : [rawAq]) : [];
  const results: GlobalHubWeather[] = [];

  cities.forEach((hub, idx) => {
    const f = forecasts[idx];
    const c = f?.current;
    if (!c) return;
    const aq = aqList[idx]?.current;
    const usAqi = typeof aq?.us_aqi === "number" ? aq.us_aqi : null;

    results.push({
      id: hub.id,
      name: hub.name,
      country: hub.country,
      region: hub.region,
      type: hub.type,
      lat: hub.lat,
      lng: hub.lng,
      timezone: f.timezone || hub.timezone,
      utcOffsetSeconds: f.utc_offset_seconds,
      temperatureC: c.temperature_2m,
      apparentTemperatureC: c.apparent_temperature,
      humidityPct: c.relative_humidity_2m,
      windSpeedKmh: c.wind_speed_10m,
      windDirectionDeg: c.wind_direction_10m,
      pressureHpa: c.surface_pressure,
      cloudCoverPct: c.cloud_cover,
      precipitationMm: c.precipitation,
      weatherCode: c.weather_code,
      condition: weatherCodeToLabel(c.weather_code),
      isDay: c.is_day === 1,
      usAqi,
      pm25: typeof aq?.pm2_5 === "number" ? aq.pm2_5 : null,
      aqiCategory: aqiCategory(usAqi),
    });
  });

  return results;
}

export async function getGlobalHubWeather(): Promise<ApiEnvelope<GlobalHubWeather[]>> {
  const cacheKey = "weather:global-hubs-v2";
  const cached = getCached<ApiEnvelope<GlobalHubWeather[]>>(cacheKey);
  if (cached) return cached;

  try {
    const mid = Math.ceil(WEATHER_HUB_CITIES.length / 2);
    const chunks = await Promise.allSettled([
      fetchWeatherChunk(WEATHER_HUB_CITIES.slice(0, mid)),
      fetchWeatherChunk(WEATHER_HUB_CITIES.slice(mid)),
    ]);

    const hubs: GlobalHubWeather[] = [];
    for (const c of chunks) {
      if (c.status === "fulfilled") {
        hubs.push(...c.value);
      }
    }

    if (hubs.length === 0) {
      const firstErr = chunks.find((c): c is PromiseRejectedResult => c.status === "rejected");
      throw firstErr?.reason instanceof Error
        ? firstErr.reason
        : new Error("Open-Meteo returned no city weather data.");
    }

    const envelope: ApiEnvelope<GlobalHubWeather[]> = {
      data: hubs,
      meta: {
        status: "LIVE",
        source: "Open-Meteo Batch Weather & Air Quality",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: `Live telemetry across ${hubs.length} major world cities in 5 continents.`,
      },
    };
    lastGoodHubsEnvelope = envelope;
    // 5-min TTL respects Open-Meteo free-tier quota (weather models update every 15-60 min)
    setCached(cacheKey, envelope, 5 * 60 * 1000);
    return envelope;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Batch weather request failed.";
    if (lastGoodHubsEnvelope) {
      return {
        ...lastGoodHubsEnvelope,
        meta: {
          ...lastGoodHubsEnvelope.meta,
          status: "HISTORICAL",
          note: `Open-Meteo temporarily limited (${errMsg}); showing last verified snapshot from ${lastGoodHubsEnvelope.meta.fetchedAt}.`,
        },
      };
    }
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "Open-Meteo Batch Weather & Air Quality",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: errMsg,
      },
    };
  }
}

