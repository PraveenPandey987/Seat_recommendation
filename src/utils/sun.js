// src/utils/sun.js
import SunCalc from "suncalc";
import { rad2deg } from "../lib/math.js";

/**
 * Convert SunCalc azimuth/elevation to azDeg/elDeg in degrees.
 * SunCalc azimuth is measured from south and increases westward.
 * We convert to 0..360 from true north, clockwise.
 */
export function sunAzEl(sample) {
  const date = new Date(sample.t);
  const pos = SunCalc.getPosition(date, sample.lat, sample.lon);
  const azFromSouthRad = pos.azimuth;   // radians
  const altRad = pos.altitude;          // radians

  let azFromNorthDeg = (rad2deg(azFromSouthRad) + 180) % 360;
  if (azFromNorthDeg < 0) azFromNorthDeg += 360;

  const elDeg = rad2deg(altRad);
  return { azDeg: azFromNorthDeg, elDeg };
}
