import { DEMO_GPS_TOLERANCE_M } from '../../config/riskConfig';
import { pointToLineDistanceM } from '../../features/geospatial/geoUtils';
import type { LocationVerification, RoadSegment } from '../../types';

/**
 * Requests browser geolocation ONLY after explicit user trigger.
 * Computes shortest metric distance to the assigned road segment LineString.
 */
export async function verifyLocationWithBrowserGPS(
  segment: RoadSegment,
  toleranceM: number = DEMO_GPS_TOLERANCE_M
): Promise<LocationVerification> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      status: 'NOT_VERIFIED',
      latitude: null,
      longitude: null,
      accuracyM: null,
      distanceToSegmentM: null,
      toleranceM,
      permissionState: 'unsupported',
      verifiedAt: new Date().toISOString(),
      exceptionReason: 'Browser does not support Geolocation API.',
    };
  }

  let permissionState: LocationVerification['permissionState'] = 'unknown';
  try {
    if (navigator.permissions?.query) {
      const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      permissionState = perm.state;
    }
  } catch {
    permissionState = 'unknown';
  }

  return new Promise<LocationVerification>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy);
        const dist = Math.round(pointToLineDistanceM([lng, lat], segment.geometry.coordinates));
        const withinTolerance = dist <= toleranceM;
        resolve({
          status: withinTolerance ? 'VERIFIED_REAL_GPS' : 'NOT_VERIFIED',
          latitude: lat,
          longitude: lng,
          accuracyM: acc,
          distanceToSegmentM: dist,
          toleranceM,
          permissionState: 'granted',
          verifiedAt: new Date().toISOString(),
          exceptionReason: withinTolerance
            ? undefined
            : `Reported GPS position is ${dist} m away from segment (demo tolerance ${toleranceM} m). Log an exception if remote review is required.`,
        });
      },
      (err) => {
        const denied = err.code === err.PERMISSION_DENIED;
        resolve({
          status: 'NOT_VERIFIED',
          latitude: null,
          longitude: null,
          accuracyM: null,
          distanceToSegmentM: null,
          toleranceM,
          permissionState: denied ? 'denied' : permissionState,
          verifiedAt: new Date().toISOString(),
          exceptionReason: denied
            ? 'GPS permission denied by user or browser context.'
            : `Location unavailable: ${err.message || 'signal timeout'}`,
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

/**
 * Generates an explicitly labelled SIMULATED demonstration GPS check so jury members
 * outside Chengalpattu–Tindivanam can walk through the inspection submission flow.
 * Never labelled as genuinely verified real GPS.
 */
export function createSimulatedDemoVerification(
  segment: RoadSegment,
  toleranceM: number = DEMO_GPS_TOLERANCE_M
): LocationVerification {
  const [lng, lat] = segment.midpoint;
  // Offset slightly (~24 m) onto safe roadside shoulder
  const simLat = lat + 0.00018;
  const simLng = lng + 0.00014;
  const dist = Math.round(pointToLineDistanceM([simLng, simLat], segment.geometry.coordinates));
  return {
    status: 'DEMO_SIMULATED',
    latitude: simLat,
    longitude: simLng,
    accuracyM: 18,
    distanceToSegmentM: dist,
    toleranceM,
    permissionState: 'prompt',
    verifiedAt: new Date().toISOString(),
  };
}

export function buildExternalNavigationUrl(segment: RoadSegment): string {
  const [lng, lat] = segment.midpoint;
  return `https://www.openstreetmap.org/directions?to=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
