
// document.getElementById("flight-form").addEventListener("submit", (e) => {
//   e.preventDefault();
//   const from = fromSel.value;
//   const to   = toSel.value;

//   if (!AIRPORTS[from] || !AIRPORTS[to]) {
//     alert("Please pick valid airports.");
//     return;
//   }
//   if (from === to) {
//     alert("From and To cannot be the same.");
//     return;
//   }

//   const duration = Math.max(1, parseInt(document.getElementById("duration").value, 10) || 320);
//   // datetime-local is local time; convert to ISO UTC
//   const depLocal = document.getElementById("depUTC").value; // "YYYY-MM-DDTHH:mm"
//   const depUTC = new Date(depLocal ? depLocal : "2025-12-12T00:15").toISOString();

//   const samplesN = Math.max(2, parseInt(document.getElementById("samples").value, 10) || 24);

//  flights = { from, to, durationMin: duration, depUTC, samplesN };
//   const samples = buildSamples(flight);

// });