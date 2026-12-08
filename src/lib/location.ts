export interface CapturedLocation {
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  location_label: string;
  location_captured: boolean;
  error?: string;
}

export function formatReadableLocation(
  lat: number | null,
  lng: number | null,
  accuracyM?: number | null,
  fallbackArea?: string | null
): string {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return fallbackArea ? `${fallbackArea} (GPS not captured)` : 'not captured';
  }
  const coords = `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
  const acc = accuracyM && Number.isFinite(accuracyM) ? ` (±${Math.round(accuracyM)}m)` : '';
  return fallbackArea ? `${fallbackArea} — ${coords}${acc}` : `${coords}${acc}`;
}

export function buildGoogleMapsUrl(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
