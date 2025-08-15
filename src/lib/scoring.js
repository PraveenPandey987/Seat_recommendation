// src/lib/scoring.js
import { absSinDeg, relativeAzimuthDeg } from "./math.js";

export function elevationWeight(elevDeg, opts = {}) {
  const elevMin = opts.elevMinDeg ?? -4;
  const elevMax = opts.elevMaxDeg ?? 10;
  const highTaperAt = opts.highTaperAt ?? elevMax;
  const minHighWeight = opts.minHighWeight ?? 0.5;
  if (elevDeg < elevMin || elevDeg > elevMax) return 0;
  if (elevDeg < 0) {
    const span = -elevMin;
    return (elevDeg - elevMin) / span;
  } else {
    if (elevMax <= 0) return 1;
    const frac = elevDeg / (highTaperAt || elevMax);
    const w = 1 - (1 - minHighWeight) * Math.min(1, Math.max(0, frac));
    return w;
  }
}

export function crossAngleWeight(relativeAzDeg) {
  return absSinDeg(relativeAzDeg);
}

export function sampleQuality(relativeAzDeg, elDeg, opts = {}) {
  const qElev  = elevationWeight(elDeg, opts);
  if (qElev === 0) return 0;
  const qCross = crossAngleWeight(relativeAzDeg);
  return qCross * qElev;
}

export function scoreSample({ azDeg, elDeg, bearingDeg, dtMin }, opts = {}) {
  const relative = relativeAzimuthDeg(azDeg, bearingDeg);
  const quality = sampleQuality(relative, elDeg, opts);
  if (quality === 0 || !isFinite(quality)) {
    return { side: null, gm: 0, quality: 0, relative };
  }
  const side = relative > 0 ? "Right" : "Left";
  const gm = quality * (dtMin ?? 0);
  return { side, gm, quality, relative };
}
