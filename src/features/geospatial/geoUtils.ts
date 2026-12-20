/**
 * Lightweight geospatial utility helpers for PreSpot.
 * Avoids heavy runtime geometry dependencies while preserving metric accuracy
 * over the ~70 km NH 32 corridor around latitude 12.45°N.
 */

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lon2 - lon1);
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Converts a geographic coordinate [lon, lat] into local East/North metres
 * relative to a corridor origin [originLon, originLat].
 * In Three.js right-handed coordinates: X = East, Z = -North.
 */
export function lonLatToLocalMeters(
  lon: number,
  lat: number,
  originLon: number,
  originLat: number
): { east: number; north: number } {
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos(toRad(originLat));
  return {
    east: (lon - originLon) * metersPerDegLon,
    north: (lat - originLat) * metersPerDegLat,
  };
}

/**
 * Shortest distance in metres from a point [lon, lat] to a LineString coordinate array.
 */
export function pointToLineDistanceM(
  point: [number, number],
  lineCoords: [number, number][]
): number {
  if (lineCoords.length === 0) return Infinity;
  if (lineCoords.length === 1) {
    return haversineDistanceM(point[1], point[0], lineCoords[0][1], lineCoords[0][0]);
  }
  const [px, py] = point;
  let best = Infinity;

  for (let i = 0; i < lineCoords.length - 1; i++) {
    const a = lineCoords[i];
    const b = lineCoords[i + 1];
    const aLocal = lonLatToLocalMeters(a[0], a[1], px, py);
    const bLocal = lonLatToLocalMeters(b[0], b[1], px, py);
    const vx = bLocal.east - aLocal.east;
    const vy = bLocal.north - aLocal.north;
    const wx = -aLocal.east;
    const wy = -aLocal.north;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq)) : 0;
    const projX = aLocal.east + t * vx;
    const projY = aLocal.north + t * vy;
    const d = Math.hypot(projX, projY);
    if (d < best) best = d;
  }
  return best;
}

export function formatCoord(value: number, posLabel: string, negLabel: string): string {
  return `${Math.abs(value).toFixed(5)}° ${value >= 0 ? posLabel : negLabel}`;
}
