export type BrowserLocation = { latitude: number; longitude: number; accuracy: number };

export function getBrowserLocation(options: { ownerSetup?: boolean } = {}): Promise<BrowserLocation> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) { reject(new Error("Location requires HTTPS or localhost.")); return; }
    if (!navigator.geolocation) { reject(new Error("Location is not available in this browser.")); return; }
    // Browser geolocation timeouts may exclude time spent waiting for permission.
    const timer = window.setTimeout(() => reject(new Error("Location is taking too long. Check the browser permission prompt and device location services, then retry.")), 25000);
    const onError = (error: GeolocationPositionError) => { window.clearTimeout(timer); reject(new Error(error.code === 1
        ? "Location permission was denied. Allow location in your browser's site settings and retry."
        : error.code === 3
          ? "Location request timed out. Retry, or enter the restaurant's latitude and longitude manually."
          : "Your device could not determine its location. Enable device location services and retry.")); };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { window.clearTimeout(timer); resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }); },
      error => {
        if (options.ownerSetup && (error.code === 2 || error.code === 3)) {
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => { window.clearTimeout(timer); resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }); },
            onError, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
          );
        } else onError(error);
      },
      options.ownerSetup ? { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
        : { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
