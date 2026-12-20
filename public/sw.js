/* PreSpot Service Worker — Caches application shell and bundled local datasets only.
 * Explicitly NEVER caches external map tiles or cross-origin API responses.
 */
const CACHE_NAME = 'prespot-shell-v2';
const LOCAL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/demo-data/corridor.geojson',
  '/demo-data/segments.geojson',
  '/demo-data/buildings.geojson',
  '/demo-data/points-of-interest.geojson',
  '/demo-data/risk-scores.json',
  '/demo-data/dataset-metadata.json',
  '/demo-data/validation/official-blackspots.geojson',
  '/demo-data/validation/validation-metadata.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(LOCAL_ASSETS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never cache external map tiles or third-party requests
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache Vite dev modules, source files, or worker scripts
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@id') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t') ||
    url.pathname.endsWith('.mjs')
  ) {
    return;
  }

  // Network-first for JSON/GeoJSON datasets and shell assets so updates apply immediately
  event.respondWith(
    fetch(request)
      .then((response) => {
        const ct = response.headers.get('content-type') || '';
        const isDataFile = url.pathname.endsWith('.json') || url.pathname.endsWith('.geojson');
        if (response.ok && (!isDataFile || !ct.includes('text/html'))) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
