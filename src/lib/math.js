// src/lib/math.js
export function normalize360(deg) {
  let x = deg % 360;
  if (x < 0) x += 360;
  return x;
}
export function normalize180(deg) {
  let x = ((deg + 180) % 360);
  if (x < 0) x += 360;
  return x - 180;
}
export function deg2rad(d) { return (d * Math.PI) / 180; }
export function rad2deg(r) { return (r * 180) / Math.PI; }
export function absSinDeg(thetaDeg) { return Math.abs(Math.sin(deg2rad(thetaDeg))); }
export function relativeAzimuthDeg(azimuthDeg, bearingDeg) {
  return normalize180(azimuthDeg - bearingDeg);
}
