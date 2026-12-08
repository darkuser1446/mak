import { formatReadableLocation, type CapturedLocation } from '../location';

export function captureBrowserLocation(
  fallbackArea?: string,
  timeoutMs = 8000
): Promise<CapturedLocation> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        lat: null,
        lng: null,
        accuracy_m: null,
        location_label: 'not captured',
        location_captured: false,
        error: 'GPS is not supported on this browser.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy_m = pos.coords.accuracy ?? null;
        resolve({
          lat,
          lng,
          accuracy_m,
          location_label: formatReadableLocation(lat, lng, accuracy_m, fallbackArea),
          location_captured: true,
        });
      },
      (err) => {
        let msg = 'GPS unavailable — location not captured.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Location permission denied — location marked as not captured.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = 'GPS is turned off — location marked as not captured.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'GPS timed out — location marked as not captured.';
        }
        resolve({
          lat: null,
          lng: null,
          accuracy_m: null,
          location_label: 'not captured',
          location_captured: false,
          error: msg,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      }
    );
  });
}
