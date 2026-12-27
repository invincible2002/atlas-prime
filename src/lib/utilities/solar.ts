/**
 * Calculates approximate subsolar point (latitude, longitude in degrees)
 * for any UTC Date using standard solar declination & equation-of-time approximations.
 * Accurate within ~0.5° for day/night terminator rendering on the 3D Earth.
 */
export function getSubsolarPoint(date: Date = new Date()): { lat: number; lng: number } {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / 86_400_000 + 1;

  // Fractional year in radians
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (date.getUTCHours() - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians -> degrees)
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const utcMinutes =
    date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;

  // Solar noon longitude: 0° at 12:00 UTC + equation of time
  let lng = 180 - ((utcMinutes + eqTime) / 4);
  if (lng > 180) lng -= 360;
  if (lng < -180) lng += 360;

  return {
    lat: (declRad * 180) / Math.PI,
    lng,
  };
}
