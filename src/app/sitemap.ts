import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://atlas-prime-three.vercel.app";

const CORE_ROUTES = [
  { path: "/", priority: 1.0, changeFrequency: "daily" as const },
  { path: "/globe", priority: 0.95, changeFrequency: "daily" as const },
  { path: "/dashboard", priority: 0.9, changeFrequency: "hourly" as const },
  { path: "/countries", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/news", priority: 0.85, changeFrequency: "hourly" as const },
  { path: "/weather", priority: 0.85, changeFrequency: "hourly" as const },
  { path: "/compare", priority: 0.8, changeFrequency: "daily" as const },
  { path: "/satellites", priority: 0.8, changeFrequency: "hourly" as const },
  { path: "/analytics", priority: 0.85, changeFrequency: "weekly" as const },
  { path: "/assistant", priority: 0.8, changeFrequency: "weekly" as const },
  { path: "/about", priority: 0.6, changeFrequency: "monthly" as const },
];

const FEATURED_COUNTRIES = ["IND", "USA", "CHN", "JPN", "DEU", "GBR", "FRA", "BRA", "AUS", "CAN", "KEN", "SGP"];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    ...CORE_ROUTES.map((r) => ({
      url: `${SITE_URL}${r.path}`,
      lastModified: now,
      changeFrequency: r.changeFrequency,
      priority: r.priority,
    })),
    ...FEATURED_COUNTRIES.map((code) => ({
      url: `${SITE_URL}/countries/${code}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
