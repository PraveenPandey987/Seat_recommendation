// src/utils/greatcircle.js
// Great-circle interpolation and initial bearing on a sphere (WGS84 radius not required for angles)
import { deg2rad, rad2deg, normalize360 } from "../lib/math.js";

/** Convert lat/lon (deg) to ECEF unit vector */
function latLonToVec(latDeg, lonDeg) {
  const lat = deg2rad(latDeg);
  const lon = deg2rad(lonDeg);
  const clat = Math.cos(lat), slat = Math.sin(lat);
  const clon = Math.cos(lon), slon = Math.sin(lon);
  return [clat*clon, clat*slon, slat];
}

/** Convert ECEF unit vector to lat/lon (deg) */
function vecToLatLon([x,y,z]) {
  const hyp = Math.hypot(x, y);
  const lat = Math.atan2(z, hyp);
  const lon = Math.atan2(y, x);
  return { latDeg: rad2deg(lat), lonDeg: rad2deg(lon) };
}

/** Spherical linear interpolation between two unit vectors */
function slerp(a, b, f) {
  const dot = Math.max(-1, Math.min(1, a[0]*b[0] + a[1]*b[1] + a[2]*b[2]));
  const omega = Math.acos(dot);
  if (omega === 0) return a.slice();
  const sinOmega = Math.sin(omega);
  const s1 = Math.sin((1 - f) * omega) / sinOmega;
  const s2 = Math.sin(f * omega) / sinOmega;
  return [ a[0]*s1 + b[0]*s2, a[1]*s1 + b[1]*s2, a[2]*s1 + b[2]*s2 ];
}

/** Build N evenly spaced points (including endpoints) along great-circle */
export function greatCirclePoints(start, end, N) {
  const A = latLonToVec(start.lat, start.lon);
  const B = latLonToVec(end.lat, end.lon);
  const out = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    const v = slerp(A, B, f);
    const p = vecToLatLon(v);
    out.push({ lat: p.latDeg, lon: p.lonDeg, fraction: f });
  }
  return out;
}

/** Initial bearing from point A to B (deg from true north, clockwise) */
export function initialBearingDeg(a, b) {
  const lat1 = deg2rad(a.lat), lat2 = deg2rad(b.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1)*Math.cos(lat2)*Math.cos(dLon) - Math.sin(lat1)*Math.sin(lat2);
  const brng = Math.atan2(y, x); // -pi..pi relative to north
  return normalize360(rad2deg(brng));
}

// === distance-based great-circle helpers ===
// keep R consistent with the rest of your codebase
const R_EARTH_KM = 6371;

const toRad = d => d * Math.PI / 180;
const toDeg = r => r * 180 / Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function wrapLon180(lonDeg) {
  // normalize to [-180, 180)
  let L = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  if (L === 180) L = -180;
  return L;
}

// Haversine great-circle distance (km)
export function distanceKm(a, b) {
  const φ1 = toRad(a.lat), φ2 = toRad(b.lat);
  const dφ = toRad(b.lat - a.lat);
  const dλ = toRad(b.lon - a.lon);

  const s1 = Math.sin(dφ / 2);
  const s2 = Math.sin(dλ / 2);
  const h = s1 * s1 + Math.cos(φ1) * Math.cos(φ2) * s2 * s2;
  const σ = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  return R_EARTH_KM * σ;
}

// Convenience alias
export function gcTotalDistanceKm(start, end) {
  return distanceKm(start, end);
}

// lat/lon <-> 3D unit vector
function latLonToVec3d({ lat, lon }) {
  const φ = toRad(lat), λ = toRad(lon);
  const cφ = Math.cos(φ);
  return { x: cφ * Math.cos(λ), y: cφ * Math.sin(λ), z: Math.sin(φ) };
}
function vecToLatLon3d({ x, y, z }) {
  const hyp = Math.hypot(x, y);
  const φ = Math.atan2(z, hyp);
  const λ = Math.atan2(y, x);
  return { lat: toDeg(φ), lon: wrapLon180(toDeg(λ)) };
}

/**
 * Point at fraction f along the great-circle from start (f=0) to end (f=1).
 * Uses spherical linear interpolation (slerp); falls back safely if nearly collinear/antipodal.
 */
export function gcPointAtFraction(start, end, f) {
  if (f <= 0) return { lat: start.lat, lon: start.lon, fraction: 0 };
  if (f >= 1) return { lat: end.lat, lon: end.lon, fraction: 1 };

  const A = latLonToVec3d(start);
  const B = latLonToVec3d(end);
  let dot = A.x * B.x + A.y * B.y + A.z * B.z;
  dot = clamp(dot, -1, 1);

  const σ = Math.acos(dot);
  const sinσ = Math.sin(σ);

  // extremely close or antipodal -> linear fallback in lat/lon space
  if (sinσ < 1e-12) {
    return {
      lat: start.lat + f * (end.lat - start.lat),
      lon: start.lon + f * (end.lon - start.lon),
      fraction: f
    };
  }

  const a = Math.sin((1 - f) * σ) / sinσ;
  const b = Math.sin(f * σ) / sinσ;

  const x = a * A.x + b * B.x;
  const y = a * A.y + b * B.y;
  const z = a * A.z + b * B.z;

  return { ...vecToLatLon3d({ x, y, z }), fraction: f };
}

/**
 * Great-circle polyline sampled every `stepKm` (~5 km) including endpoints.
 * Returns: [{ lat, lon, fraction }, ...]   with fraction in [0,1].
 */
export function greatCirclePointsByStepKm(start, end, stepKm = 5) {
  if (!Number.isFinite(stepKm) || stepKm <= 0) {
    throw new Error("greatCirclePointsByStepKm: stepKm must be > 0");
  }

  const D = gcTotalDistanceKm(start, end);
  if (D === 0) return [{ lat: start.lat, lon: start.lon, fraction: 0 }];

  // number of segments so that each is <= stepKm
  const segments = Math.max(1, Math.ceil(D / stepKm));
  const pts = [];

  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    pts.push(gcPointAtFraction(start, end, f));
  }

  // ensure exact end (avoid rounding drift)
  pts[pts.length - 1] = { lat: end.lat, lon: end.lon, fraction: 1 };
  return pts;
}
