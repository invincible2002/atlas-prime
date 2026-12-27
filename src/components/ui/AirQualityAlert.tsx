import { AlertTriangle, ShieldAlert } from "lucide-react";

interface AirQualityAlertProps {
  aqi: number | null | undefined;
  locationName: string;
  pm25?: number | null;
}

export function AirQualityAlert({ aqi, locationName, pm25 }: AirQualityAlertProps) {
  if (aqi === null || aqi === undefined || aqi <= 150) return null;

  const isHazardous = aqi > 300;
  const isVeryUnhealthy = aqi > 200 && aqi <= 300;

  const severityLabel = isHazardous
    ? "Hazardous Air Quality Alert"
    : isVeryUnhealthy
      ? "Very Unhealthy Air Quality Alert"
      : "Unhealthy Air Quality Advisory";

  const advice = isHazardous
    ? "Avoid all outdoor physical exertion, keep windows closed, and run indoor HEPA filtration where available."
    : isVeryUnhealthy
      ? "Limit prolonged outdoor activity and consider wearing a well-fitting N95/KN95 mask outdoors."
      : "Sensitive groups should reduce prolonged outdoor exertion; general public should limit heavy outdoor exercise.";

  const style = isHazardous
    ? "border-rose-500/45 bg-rose-500/12 text-rose-100"
    : isVeryUnhealthy
      ? "border-orange-400/45 bg-orange-500/12 text-orange-100"
      : "border-amber-400/45 bg-amber-500/12 text-amber-100";

  const Icon = isHazardous ? ShieldAlert : AlertTriangle;

  return (
    <div role="alert" className={`rounded-2xl border px-4 py-3.5 flex items-start gap-3 ${style}`}>
      <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-0.5 text-xs">
        <p className="font-semibold">
          {severityLabel} — {locationName} (US AQI {aqi}
          {pm25 !== null && pm25 !== undefined ? ` · PM2.5 ${pm25.toFixed(1)} µg/m³` : ""})
        </p>
        <p className="opacity-90 leading-relaxed">{advice}</p>
      </div>
    </div>
  );
}
