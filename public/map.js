// public/map.js
import { greatCirclePoints, initialBearingDeg, greatCirclePointsByStepKm } from "../src/utils/greatcircle.js";
import { sunAzEl } from "../src/utils/sun.js";
import { runFlightsExternal as runFlights} from "../examples/run.js";   // <-- new import

// REMOVE the old const AIRPORTS = { ... } block

// Use a dynamic map keyed by IATA (e.g., "LHR")
let AIRPORTS = {};
let ALL_AIRPORT_CODES = [];

// Load and normalize airports.json (expects fields: IATA, City, "Airport Name", Country, Latitude, Longitude)
async function loadAirports(url = "./airports.json") {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load airports.json: ${res.status}`);
  const raw = await res.json();

  // Build a clean map: { CODE: { lat, lon, city, name, country } }
  const out = {};
  for (const a of raw) {
    const code = (a.IATA || "").trim().toUpperCase();
    const lat = Number(a.Latitude);
    const lon = Number(a.Longitude);
    if (!code || !Number.isFinite(lat) || !Number.isFinite(lon)) continue; // skip incomplete rows
    out[code] = {
      lat, lon,
      city: a.City || "",
      name: a["Airport Name"] || "",
      country: a.Country || "",
    };
  }
  AIRPORTS = out;
  ALL_AIRPORT_CODES = Object.keys(AIRPORTS).sort();
}


function airportLabel(code, a = AIRPORTS[code]) {
  if (!a) return code;
  // e.g., "LHR — London • Heathrow"
  const bits = [code];
  const rhs = [a.city, a.name].filter(Boolean).join(" • ");
  if (rhs) bits.push("— " + rhs);
  return bits.join(" ");
}

// --- keep your existing AIRPORTS and airportLabel(...) ---

function cmpLexo(a, b) {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function setSelectOptions(selectEl, codes) {
  const prev = selectEl.value;
  selectEl.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const code of codes) {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = airportLabel(code, AIRPORTS[code]);
    frag.appendChild(opt);
  }
  selectEl.appendChild(frag);
  if (codes.includes(prev)) selectEl.value = prev;
  else if (codes.length)    selectEl.value = codes[0];
}

function filterSelect(selectEl, query) {
  const q = (query || "").trim().toLowerCase();
  const labeled = ALL_AIRPORT_CODES.map(code => ({
    code, label: airportLabel(code, AIRPORTS[code]),
  }));

  if (!q) {
    const codes = labeled.sort((x, y) => cmpLexo(x.label, y.label)).map(x => x.code);
    return setSelectOptions(selectEl, codes);
  }

  const scored = labeled
    .map(x => {
      const L = x.label.toLowerCase();
      const idx = L.indexOf(q);
      let score = Infinity;
      if (idx === 0) score = 0;       // prefix match
      else if (idx > -1) score = 1;   // substring match
      return { ...x, score, idx };
    })
    .filter(x => x.score !== Infinity)
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;   // prefix first
      if (a.score === 1 && a.idx !== b.idx) return a.idx - b.idx; // earlier substring
      return cmpLexo(a.label, b.label);
    });

  setSelectOptions(selectEl, scored.map(x => x.code));
}


function getFilteredCodes(query) {
  const q = (query || "").trim().toLowerCase();
  const labeled = ALL_AIRPORT_CODES.map(code => ({
    code, label: airportLabel(code, AIRPORTS[code]),
  }));

  if (!q) return labeled.sort((a,b)=>a.label.localeCompare(b.label, undefined, {sensitivity:"base"}))
                        .map(x=>x.code);

  return labeled
    .map(x => {
      const L = x.label.toLowerCase();
      const idx = L.indexOf(q);
      let score = Infinity;
      if (idx === 0) score = 0; else if (idx > -1) score = 1;
      return { ...x, score, idx };
    })
    .filter(x => x.score !== Infinity)
    .sort((a,b)=>{
      if (a.score !== b.score) return a.score - b.score;
      if (a.score === 1 && a.idx !== b.idx) return a.idx - b.idx;
      return a.label.localeCompare(b.label, undefined, {sensitivity:"base"});
    })
    .map(x => x.code);
}


// // Update populateAirportSelect to use the new setter
// function populateAirportSelect(selectEl, airports) {
//   setSelectOptions(selectEl, Object.keys(airports).sort());
// }

function buildSamples(f) {
  const start = AIRPORTS[f.from], end = AIRPORTS[f.to];
  if (!start || !end) throw new Error(`Unknown IATA code(s): ${f.from}, ${f.to}`);
  const pts = greatCirclePoints(start, end, f.samplesN);
  const dtMin = f.durationMin / f.samplesN;
  return pts.map((p, i) => {
    const t = new Date(new Date(f.depUTC).getTime() + i * dtMin * 60000);
    const bearingDeg = i < pts.length - 1 ? initialBearingDeg(p, pts[i+1]) : initialBearingDeg(pts[i-1], p);
    return { t, lat: p.lat, lon: p.lon, bearingDeg, dtMin, fraction: p.fraction };
  });
}




const STEP_KM = 5; // distance granularity

function buildSamplesByDistance(f) {
  const start = AIRPORTS[f.from], end = AIRPORTS[f.to];
  if (!start || !end) throw new Error(`Unknown IATA code(s): ${f.from}, ${f.to}`);

  // 1) points every 5 km along the GC
  const pts = greatCirclePointsByStepKm(start, end, STEP_KM); // includes start and end
  const segments = Math.max(1, pts.length - 1);

  // 2) constant-speed time model
  const dtMin = f.durationMin / pts.length; // keep same semantics as before (N samples -> sum dtMin = duration)
  const t0 = new Date(f.depUTC).getTime();

  return pts.map((p, i) => {
    const t = new Date(t0 + i * dtMin * 60000);
    const bearingDeg = i < pts.length - 1 ? initialBearingDeg(p, pts[i+1])
                                          : initialBearingDeg(pts[i-1], p);
    return { t, lat: p.lat, lon: p.lon, bearingDeg, dtMin, fraction: p.fraction };
  });
}

function offsetPoint(latDeg, lonDeg, bearingDeg, distanceKm) {
  const R = 6371;
  const d = distanceKm / R;
  const lat = (Math.PI/180) * latDeg;
  const lon = (Math.PI/180) * lonDeg;
  const br  = (Math.PI/180) * bearingDeg;

  const sinLat = Math.sin(lat), cosLat = Math.cos(lat);
  const sinD = Math.sin(d), cosD = Math.cos(d);
  const sinLat2 = sinLat * cosD + cosLat * sinD * Math.cos(br);
  const lat2 = Math.asin(sinLat2);
  const y = Math.sin(br) * sinD * cosLat;
  const x = cosD - sinLat * sinLat2;
  const lon2 = lon + Math.atan2(y, x);

  return { lat: lat2 * 180/Math.PI, lon: lon2 * 180/Math.PI };
}

function initMap(id = "map") {
  const m = L.map(id, { worldCopyJump: true });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 8, attribution: "&copy; OpenStreetMap"
  }).addTo(m);
  return m;
}

const planeIcon = L.divIcon({ className: "plane-icon", html: "✈️" });
function sunIconWithLabel(elDeg) {
  // one marker that includes both icon + degrees, so it counts as a single marker
  return L.divIcon({
    className: "sun-icon",
    html: `☀️<span class="sun-deg">${elDeg.toFixed(1)}°</span>`
  });
  
}

function endpointIcon(text, kind) {
  // kind: "start" | "end"
  const cls = kind === "start" ? "ep-start" : "ep-end";
  return L.divIcon({
    className: `endpoint ${cls}`,
    html: `<div class="ep-chip">${text}</div>`,
  });
}

function arrowIcon(angleDeg) {
  // a rotated arrow glyph; rotate in CSS inline
  return L.divIcon({
    className: "arrowhead",
    html: `<div style="transform: rotate(${angleDeg}deg);">➤</div>`,
  });
}


function pickIndices(n, k) {
  if (n <= 0) return [];
  if (k >= n) return Array.from({ length: n }, (_, i) => i);
  if (k === 1) return [0];
  const res = [];
  for (let i = 0; i < k; i++) {
    res.push(Math.round((i * (n - 1)) / (k - 1)));
  }
  // de-dupe in case of tiny n / rounding
  return Array.from(new Set(res));
}
async function renderSamples(
  map,
  samples,
  {
    fromCode = "FROM",
    toCode   = "TO",
    sunOffsetKm = 200,
    maxPlaneMarkers = 15,
    arrowCount = 8,             // how many arrowheads to sprinkle
  } = {}
) {
  // full geometry
  const latlngs = samples.map(s => [s.lat, s.lon]);
  const route = L.polyline(latlngs, { weight: 3, opacity: 0.6 }).addTo(map);
  map.fitBounds(route.getBounds().pad(0.2));

  // --- Endpoint badges ---
  const first = samples[0], last = samples[samples.length - 1];
  L.marker([first.lat, first.lon], { icon: endpointIcon(fromCode, "start") })
    .addTo(map)
    .bindTooltip(`From ${fromCode}`, { permanent: false });

  L.marker([last.lat, last.lon], { icon: endpointIcon(toCode, "end") })
    .addTo(map)
    .bindTooltip(`To ${toCode}`, { permanent: false });

 
  const planeCount = Math.min(maxPlaneMarkers, samples.length);
  const idxs = pickIndices(samples.length, planeCount);

  for (const i of idxs) {
    const s = samples[i];

    // plane
    L.marker([s.lat, s.lon], { icon: planeIcon })
      .addTo(map)
      .bindTooltip(`${s.t?.toISOString?.() ?? ""}`, { permanent: false });

    // sun + ray
    const { azDeg, elDeg } = sunAzEl(s);
    const sunPt = offsetPoint(s.lat, s.lon, azDeg, sunOffsetKm);
    L.marker([sunPt.lat, sunPt.lon], {
      icon: L.divIcon({ className: "sun-icon", html: `☀️<span class="sun-deg">${elDeg.toFixed(1)}°</span>` })
    }).addTo(map);

    L.polyline([[s.lat, s.lon], [sunPt.lat, sunPt.lon]], {
      weight: 1.5,
      opacity: 0.7,
      dashArray: "4,4",
    }).addTo(map);
  }
}

function clearNonTileLayers(map) {
  map.eachLayer(layer => { if (!("_url" in layer)) map.removeLayer(layer); });
}

function formatResult(r) {
  if (r.side === "No strong recommendation") {
    return `
      <h3>${r.flight}</h3>
      <div class="muted">No strong recommendation.</div>
      <div>Total golden km: ${r.totalKM.toFixed(1)}</div>
    `;
  }
  const gd = r.side === "Left" ? r.leftKM : r.rightKM;
  return `
    <h3>${r.flight}</h3>
    <div><strong>${r.side} side</strong> — ~${gd.toFixed(1)} golden km</div>
    <div class="muted">Confidence: ${(r.confidence * 100).toFixed(0)}%</div>
    <div class="muted">Total: ${r.totalKM.toFixed(1)} km (L ${r.leftKM.toFixed(1)}, R ${r.rightKM.toFixed(1)})</div>
  `;
}

// ---- Boot ----
// ---- Boot ----
const map = initMap("map");
const resultsEl = document.getElementById("results");

const fromSel    = document.getElementById("from");
const toSel      = document.getElementById("to");
const fromSearch = document.getElementById("fromSearch");
const toSearch   = document.getElementById("toSearch");

function populateAirportSelect(selectEl) {
  setSelectOptions(selectEl, ALL_AIRPORT_CODES);
}

(async function bootstrap() {
  try {
    await loadAirports("./airports.json");

    populateAirportSelect(fromSel);
    populateAirportSelect(toSel);

    // Sensible defaults if available, else first two
    fromSel.value = AIRPORTS.DEL ? "DEL" : ALL_AIRPORT_CODES[0];
    toSel.value   = AIRPORTS.SIN ? "SIN" : ALL_AIRPORT_CODES.find(c => c !== fromSel.value) || ALL_AIRPORT_CODES[0];

    // live search
    fromSearch.addEventListener("input", () => filterSelect(fromSel, fromSearch.value));
    toSearch.addEventListener("input",   () => filterSelect(toSel,   toSearch.value));
    [fromSearch, toSearch].forEach((inp, i) => {
      const sel = i === 0 ? fromSel : toSel;
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); if (!sel.value) filterSelect(sel, inp.value); sel.focus(); }
      });
    });

    // Form submit (unchanged except AIRPORTS now comes from JSON)
  document.getElementById("flight-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  // 1) If the user typed in the search inputs, pick the top filtered item
  const fromCodes = getFilteredCodes(fromSearch.value);
  const toCodes   = getFilteredCodes(toSearch.value);

  if (fromSearch.value && fromCodes.length) {
    fromSel.value = fromCodes.includes(fromSel.value) ? fromSel.value : fromCodes[0];
  }
  if (toSearch.value && toCodes.length) {
    toSel.value = toCodes.includes(toSel.value) ? toSel.value : toCodes[0];
  }

  // 2) Now read the (possibly updated) selections
  const from = fromSel.value;
  const to   = toSel.value;
  

  if (!AIRPORTS[from] || !AIRPORTS[to] || from === to) {
    alert("Pick two different valid airports."); return;
  }

  const durationMin = 320;
  const depLocal = document.getElementById("depUTC").value;
  const depUTC = new Date(depLocal ? depLocal : "2025-12-12T00:15").toISOString();
  const samplesN = Math.max(2, Math.round(durationMin / 40));

  const flight = { code: `${from}→${to}`, from, to, depUTC, durationMin, samplesN };

  // 3) Draw fresh route + recompute result
  clearNonTileLayers(map);
  const samples = buildSamplesByDistance(flight);
  await renderSamples(map, samples, {   fromCode: flight.from,
  toCode: flight.to,
  sunOffsetKm: 200,
  maxPlaneMarkers: 15,
  });

//    console.log("Running flight:", flight);
//    console.log("Samples:", samples);
  const { results } = await runFlights([{ ...flight, samples }]);
  const analysis = results[0];
  resultsEl.innerHTML = formatResult(analysis);
});


    // Default route on load (only if both exist)
   // Default route on load (only if both exist)
const defaultFrom = fromSel.value, defaultTo = toSel.value;
if (AIRPORTS[defaultFrom] && AIRPORTS[defaultTo]) {
  const flight = {
    code: `${defaultFrom}→${defaultTo}`,
    from: defaultFrom, to: defaultTo,
    depUTC: "2025-12-12T00:15:00Z",
    durationMin: 320,
    samplesN: 24
  };

  const samples = buildSamplesByDistance(flight);
  await renderSamples(map, samples, {   fromCode: flight.from,
  toCode: flight.to,
  sunOffsetKm: 200,
  maxPlaneMarkers: 15,
  });

  // use the same path as submit: pass samples, read results, format HTML
  const { results } = await runFlights([{ ...flight, samples }]);
  resultsEl.innerHTML = formatResult(results[0]);   // ← key change (was textContent + lines)
}

  } catch (err) {
    console.error(err);
    alert("Failed to load airports list. Check public/airports.json and server logs.");
  }
})();
