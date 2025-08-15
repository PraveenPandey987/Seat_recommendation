// examples/run.js
import { computeGoldenMinutes } from "../src/lib/index.js";
import { greatCirclePoints, initialBearingDeg } from "../src/utils/greatcircle.js";
import { sunAzEl } from "../src/utils/sun.js";

// Minimal airport DB for demo. In a real app, move this to a shared module.
const AIRPORTS = {
  SFO: { lat: 37.6213, lon: -122.3790 },
  JFK: { lat: 40.6413, lon: -73.7781 },
  LHR: { lat: 51.4700, lon: -0.4543 },
  DXB: { lat: 25.2532, lon: 55.3657 },
  DEL: { lat: 28.5562, lon: 77.1000 },
  SIN: { lat: 1.3644, lon: 103.9915 },
};

function buildSamplesForFlight(f) {
  const start = AIRPORTS[f.from], end = AIRPORTS[f.to];
  const pts = greatCirclePoints(start, end, f.samplesN);
  const dtMin = f.durationMin / f.samplesN;

  return pts.map((p, i) => {
    const t = new Date(new Date(f.depUTC).getTime() + i * dtMin * 60000);
    let bearingDeg;
    if (i < pts.length - 1) bearingDeg = initialBearingDeg(p, pts[i + 1]);
    else                    bearingDeg = initialBearingDeg(pts[i - 1], p);
    return { t, lat: p.lat, lon: p.lon, bearingDeg, dtMin };
  });
}

async function analyzeSingleFlight(f) {
  const samples = buildSamplesForFlight(f);
  const sunProvider = async (s) => sunAzEl(s);

  const res = await computeGoldenMinutes(samples, sunProvider, {
    elevMinDeg: -4,
    elevMaxDeg: 10,
    minTotalGoldenMin: 5,
  });

  return {
    flight: f.code ?? `${f.from}→${f.to}`,
    ...res,              // includes side, confidence, totalGM, leftGM, rightGM
    samples,             // expose samples so map.js can reuse if you want
  };
}

/**
 * Analyze one or more flights.
 * @param {Array<{
 *   code?: string, from: string, to: string,
 *   depUTC: string, durationMin: number, samplesN: number
 * }>} flights
 * @returns {Promise<Array<object>>} results (one per flight)
 */
export async function runFlights(flights) {
  const results = [];
  for (const f of flights) {
    results.push(await analyzeSingleFlight(f));
  }
  return results;
}
