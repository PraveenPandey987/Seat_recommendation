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

