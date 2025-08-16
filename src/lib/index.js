// src/lib/index.js
import { scoreSample } from "./scoring.js";

/**
 * samples: [{ t, lat, lon, bearingDeg, dtMin }]
 * sunProvider: async (sample) => { azDeg, elDeg }
//  */
// export async function computeGoldenMinutes(samples, sunProvider, opts = {}) {
//   let leftGM = 0, rightGM = 0;
//   const perSample = [];
//   for (let i = 0; i < samples.length; i++) {
//     const s = samples[i];
//     const { azDeg, elDeg } = await sunProvider(s);
//     const res = scoreSample({ azDeg, elDeg, bearingDeg: s.bearingDeg, dtMin: s.dtMin }, opts);
//     perSample.push({ idx: i, ...res, t: s.t, lat: s.lat, lon: s.lon });
//     if (res.side === "Left") leftGM += res.gm;
//     else if (res.side === "Right") rightGM += res.gm;
//   }
//   const totalGM = leftGM + rightGM;
//   let side = "No strong recommendation";
//   let confidence = 0;
//   const minTotal = opts.minTotalGoldenMin ?? 5;
//   if (totalGM >= minTotal) {
//     side = rightGM > leftGM ? "Right" : "Left";
//     confidence = totalGM > 0 ? Math.max(leftGM, rightGM) / totalGM : 0;
//   }
//   return { leftGM, rightGM, totalGM, side, confidence, perSample };
// }
// src/lib/index.js
// keep other imports as-is
import { distanceKm } from "../utils/greatcircle.js";

// simple helpers (same shape as your README math)
const norm180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;

// cross-angle quality: |sin(relative azimuth)|
function qCross(relAzDeg) {
  return Math.abs(Math.sin((relAzDeg * Math.PI) / 180));
}

// elevation quality: example piecewise from the doc
function qElev(elDeg, elevMinDeg = -4, elevMaxDeg = 10) {
  if (elDeg < elevMinDeg || elDeg > elevMaxDeg) return 0;
  if (elDeg < 0) return (elDeg - elevMinDeg) / (0 - elevMinDeg); // ramps 0→1 over [-4,0]
  // 0..10 : 1 down to 0.5 (example taper)
  return 1 - 0.05 * elDeg;
}

/**
 * Distance-integrated "golden kilometers".
 * samples: [{ lat, lon, bearingDeg, t? ... }]
 * sunProvider: async ({ t, lat, lon }) => { azDeg, elDeg }
 * opts: { elevMinDeg, elevMaxDeg, minTotalGoldenKm }
 */
export async function computeGoldenDistance(samples, sunProvider, opts = {}) {
  const elevMinDeg = opts.elevMinDeg ?? -4;
  const elevMaxDeg = opts.elevMaxDeg ?? 10;
  const minTotalGoldenKm = opts.minTotalGoldenKm ?? 5;

  if (!samples || samples.length < 2) {
    return {
      side: "No strong recommendation",
      leftKM: 0, rightKM: 0, totalKM: 0, confidence: 0,
    };
  }

  let leftKM = 0;
  let rightKM = 0;

  // iterate over segments so Δs uses forward length
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];

    const segKm = distanceKm(a, b);             // Δs_i
    if (!(segKm > 0)) continue;

    // sun at sample 'a' (could also use mid-segment; 'a' is fine and fast)
    const { azDeg, elDeg } = await sunProvider(a);

    const relAz = norm180(azDeg - a.bearingDeg);
    const qc = qCross(relAz);
    const qe = qElev(elDeg, elevMinDeg, elevMaxDeg);

    const gm = qc * qe * segKm;                 // <-- distance, not time

    if (relAz > 0) rightKM += gm; else if (relAz < 0) leftKM += gm;
    // relAz == 0 contributes nothing to either side (qc==0 anyway)
  }

  const totalKM = leftKM + rightKM;
  let side = "No strong recommendation";
  let confidence = 0;

  if (totalKM >= minTotalGoldenKm) {
    side = rightKM > leftKM ? "Right" : (leftKM > rightKM ? "Left" : "No strong recommendation");
    confidence = totalKM > 0 ? Math.max(leftKM, rightKM) / totalKM : 0;
  }

  return { side, leftKM, rightKM, totalKM, confidence };
}
