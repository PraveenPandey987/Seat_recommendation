// src/lib/index.js
import { scoreSample } from "./scoring.js";

/**
 * samples: [{ t, lat, lon, bearingDeg, dtMin }]
 * sunProvider: async (sample) => { azDeg, elDeg }
 */
export async function computeGoldenMinutes(samples, sunProvider, opts = {}) {
  let leftGM = 0, rightGM = 0;
  const perSample = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const { azDeg, elDeg } = await sunProvider(s);
    const res = scoreSample({ azDeg, elDeg, bearingDeg: s.bearingDeg, dtMin: s.dtMin }, opts);
    perSample.push({ idx: i, ...res, t: s.t, lat: s.lat, lon: s.lon });
    if (res.side === "Left") leftGM += res.gm;
    else if (res.side === "Right") rightGM += res.gm;
  }
  const totalGM = leftGM + rightGM;
  let side = "No strong recommendation";
  let confidence = 0;
  const minTotal = opts.minTotalGoldenMin ?? 5;
  if (totalGM >= minTotal) {
    side = rightGM > leftGM ? "Right" : "Left";
    confidence = totalGM > 0 ? Math.max(leftGM, rightGM) / totalGM : 0;
  }
  return { leftGM, rightGM, totalGM, side, confidence, perSample };
}
