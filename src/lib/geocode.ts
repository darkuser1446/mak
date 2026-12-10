import { formatReadableLocation } from './location';

interface NominatimAddress {
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  hamlet?: string;
  village?: string;
  town?: string;
  city?: string;
  county?: string;
  state_district?: string;
  state?: string;
}

const geocodeCache = new Map<string, string>();

export function formatNominatimAddress(address: NominatimAddress | null | undefined): string | null {
  if (!address) return null;
  const local =
    address.neighbourhood ||
    address.suburb ||
    address.hamlet ||
    address.road ||
    null;
  const cityOrTown = address.village || address.town || address.city || address.county || null;
  const region = address.state_district || address.state || null;

  const parts: string[] = [];
  for (const part of [local, cityOrTown, region]) {
    const clean = part?.trim();
    if (clean && !parts.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  }
  return parts.length > 0 ? parts.slice(0, 3).join(', ') : null;
}

/**
 * Reverse-geocodes GPS coordinates into a concise readable place name (e.g. "Defence Enclave, Zirakpur, Punjab").
 */
export async function reverseGeocodeCoords(
  lat: number | null,
  lng: number | null
): Promise<string | null> {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached) return cached;

  // 1. Primary: OpenStreetMap Nominatim
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
      {
        headers: { 'User-Agent': 'MRDailyTrackingApp/1.0' },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      const formatted = formatNominatimAddress(json?.address as NominatimAddress | undefined);
      if (formatted) {
        geocodeCache.set(cacheKey, formatted);
        return formatted;
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // 2. Fallback: BigDataCloud free reverse geocode
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      const parts = [json?.locality, json?.city, json?.principalSubdivision]
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter(Boolean);
      const unique = Array.from(new Set(parts));
      if (unique.length > 0) {
        const formatted = unique.slice(0, 3).join(', ');
        geocodeCache.set(cacheKey, formatted);
        return formatted;
      }
    }
  } catch {
    // Fall through to coordinate fallback
  }

  return formatReadableLocation(lat, lng);
}
