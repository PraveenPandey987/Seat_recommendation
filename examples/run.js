// examples/run.js
import { computeGoldenMinutes } from "../src/lib/index.js";
import { greatCirclePoints, initialBearingDeg } from "../src/utils/greatcircle.js";
import { sunAzEl } from "../src/utils/sun.js";

/**
 * Build per-minute-ish samples for a flight if not provided.
 * Accepts either:
 *  - f.samples: [{ t, lat, lon, bearingDeg, dtMin }]
 *  - or from/to as {lat, lon} or IATA strings (ignored here)
 * Frontend can pass 'samples' to avoid any airport lookup here.
 */
function buildSamplesIfNeeded(f) {
  if (Array.isArray(f.samples) && f.samples.length) return f.samples;

  if (!f.from || !f.to || typeof f.from.lat !== "number" || typeof f.to.lat !== "number") {
    throw new Error("runFlightsExternal: flight is missing 'samples' OR numeric from/to coords.");
  }

  const pts = greatCirclePoints(f.from, f.to, f.samplesN);
  const dtMin = f.durationMin / f.samplesN;

  return pts.map((p, i) => {
    const t = new Date(new Date(f.depUTC).getTime() + i * dtMin * 60000);
    const bearingDeg = i < pts.length - 1 ? initialBearingDeg(p, pts[i + 1])
                                          : initialBearingDeg(pts[i - 1], p);
    return { t, lat: p.lat, lon: p.lon, bearingDeg, dtMin, fraction: p.fraction };
  });
}

/**
 * Core per-flight runner (pure, no DOM).
 */
async function runOneFlight(f) {
  const samples = buildSamplesIfNeeded(f);
  const sunProvider = async (s) => sunAzEl(s);

  const res = await computeGoldenMinutes(samples, sunProvider, {
    elevMinDeg: -4,    // start around civil twilight-ish
    elevMaxDeg: 10,    // allow some post-sunrise/ pre-sunset glow
    minTotalGoldenMin: 5,
  });

  const side = res.side;
  const gm = side === "Left" ? res.leftGM : res.rightGM;

  let line;
  if (side === "No strong recommendation") {
    line = `=== ${f.code} === No strong recommendation (total golden minutes: ${res.totalGM.toFixed(1)}).`;
  } else {
    line = `=== ${f.code} === ${side} side → ~${gm.toFixed(1)} golden minutes (confidence ${(res.confidence * 100).toFixed(0)}%)`;
  }

  return { flight: f.code, ...res, line };
}

/**
 * Public entry: take flights from the frontend and return conclusions.
 * API: runFlightsExternal([{ code, depUTC, durationMin, samplesN, samples? }])
 * Returns: { results: [...], lines: [...] }
 */
export async function runFlightsExternal(flights) {
  const results = [];
  for (const f of flights) {
    results.push(await runOneFlight(f));
  }
  const lines = results.map(r => r.line);
  return { results, lines };
}

/* Optional: preserve CLI behavior when run directly (node examples/run.js)
   To use, supply minimal demo flights including explicit coords or samples.
*/
const isDirect =
  typeof process !== "undefined" &&
  process.argv &&
  import.meta.url === `file://${process.argv[1]}`;

if (isDirect) {
  (async () => {
    // tiny demo using explicit coords (no airport DB here)
    const flights = [{
      code: "SFO→JFK",
      from: { lat: 37.6213, lon: -122.3790 },
      to:   { lat: 40.6413, lon:  -73.7781 },
      depUTC: "2025-10-20T13:00:00Z",
      durationMin: 330,
      samplesN: 40
    }];

    const { lines, results } = await runFlightsExternal(flights);
    for (const L of lines) console.log(L);
    console.log("\nRaw JSON:\n", JSON.stringify(results, null, 2));
  })().catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
}
