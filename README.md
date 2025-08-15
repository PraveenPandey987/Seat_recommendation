# golden-seats-gc
Great-circle + SunCalc demo that computes **which side** of the aircraft has better sunrise/sunset views and **how many golden minutes** you get.

## How to run
```bash
npm install
npm start
```
It will run a few hardcoded flights (SFO→JFK, LHR→DXB, DEL→SIN) and print a summary.

## What this does
1. Builds a **great-circle** between the origin/destination (no external API).
2. Samples the path uniformly in **time**.
3. Uses **SunCalc** to get azimuth/elevation at each sample.
4. Feeds those into the math library to get **Left/Right**, **golden minutes**, and **confidence**.

## Where to plug your real data
- Replace the `flights` array in `examples/run.js` with your API outputs.
- If you already have exact tracks (lat/lon/t/bearing/dt), skip great-circle and pass them straight into `computeGoldenMinutes`.

## Notes
- SunCalc azimuth is from **south**, increasing westward. This code converts it to **0–360 from true north, clockwise**.
- Elevation band defaults to **−4°..+10°**; tweak in the options if you want a different definition of "golden".
