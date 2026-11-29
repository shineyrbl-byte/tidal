// Bench validation on synthetic video with known breathing rates (60 s windows, as in the WHO count).
// Run: node --experimental-strip-types eval/bench.ts  → prints a table and writes eval/bench-results.json
import { writeFileSync } from 'node:fs';
import { MotionTracker } from '../src/motion.ts';
import { analyse } from '../src/analyse.ts';
import { classify } from '../src/imci.ts';
import { synthVideo, type SynthOpts } from '../src/synth.ts';

const RATES = [24, 30, 36, 39, 42, 46, 49, 52, 56, 59, 62, 68, 74];
const CONDITIONS: Record<string, Partial<SynthOpts>> = {
  clean: {},
  'sensor noise': { noise: 4 },
  'lighting flicker': { flicker: 0.05 },
  'hand-held shake': { shake: 0.2 },
  'irregular breathing': { jitter: 0.8 },
  'small movement (shallow)': { amp: 0.3, noise: 2 },
  'all combined': { noise: 3, flicker: 0.04, shake: 0.15, jitter: 0.6 },
  'child moves (4 s)': { moveAt: [25, 29], noise: 2 },
};
const SEEDS = [1, 2];
const THRESHOLDS = [40, 50, 60];

type Row = { cond: string; bpm: number; seed: number; est: number; quality: string; moved: number };
const rows: Row[] = [];
const t0 = Date.now();
for (const [cond, o] of Object.entries(CONDITIONS)) for (const bpm of RATES) for (const seed of SEEDS) {
  const v = synthVideo({ bpm, secs: 60, seed: seed * 100 + bpm, ...o });
  const tr = new MotionTracker(v.w, v.h, v.roi);
  v.frames.forEach((f, i) => tr.push(f, i / v.fps));
  const e = analyse(tr);
  rows.push({ cond, bpm, seed, est: +e.bpm.toFixed(2), quality: e.quality, moved: +e.moved.toFixed(3) });
}

function summarise(rs: Row[]) {
  const usable = rs.filter((r) => r.quality !== 'poor');
  const err = usable.map((r) => Math.abs(r.est - r.bpm));
  let agree = 0, n = 0, danger = 0, fastN = 0;
  for (const r of usable) for (const thr of THRESHOLDS) {
    if (Math.abs(r.bpm - thr) < 1.5) continue; // skip true rates sitting on a threshold
    n++; const truth = r.bpm >= thr, call = r.est >= thr;
    agree += +(truth === call);
    if (truth) { fastN++; if (!call) danger++; }
  }
  return {
    runs: rs.length, usable: usable.length, recount: rs.length - usable.length,
    mae: +(err.reduce((a, b) => a + b, 0) / (err.length || 1)).toFixed(2),
    within2: +(err.filter((e) => e <= 2).length / (err.length || 1)).toFixed(3),
    within5: +(err.filter((e) => e <= 5).length / (err.length || 1)).toFixed(3),
    classAgree: +(agree / (n || 1)).toFixed(3), dangerousMisses: `${danger}/${fastN}`,
    ...appDecision(rs),
  };
}
/** The app's full decision (src/imci.ts): what a health worker actually sees, including "count again" prompts. */
function appDecision(rs: Row[]) {
  const AGE: Record<number, number> = { 40: 30, 50: 6, 60: 1 }; // a child in each age band
  let shown = 0, correct = 0, recount = 0, missed = 0, fast = 0;
  for (const r of rs) for (const thr of THRESHOLDS) {
    if (Math.abs(r.bpm - thr) < 1.5) continue;
    const c = classify({ ageMonths: AGE[thr], bpm: r.est, quality: r.quality as 'good' | 'fair' | 'poor', dangers: [] });
    const truth = r.bpm >= thr;
    if (c.level === 'recount') { recount++; continue; }
    shown++; const call = c.level !== 'home'; correct += +(call === truth);
    if (truth) { fast++; if (!call) missed++; }
  }
  return { appCorrect: +(correct / (shown || 1)).toFixed(3), appRecountShare: +(recount / (shown + recount || 1)).toFixed(3), appDangerousMisses: `${missed}/${fast}` };
}

const byCond = Object.fromEntries(Object.keys(CONDITIONS).map((c) => [c, summarise(rows.filter((r) => r.cond === c))]));
const overall = summarise(rows);
console.table(byCond);
console.log('overall', overall, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
const worst = rows.filter((r) => r.quality !== 'poor').sort((a, b) => Math.abs(b.est - b.bpm) - Math.abs(a.est - a.bpm)).slice(0, 8);
console.log('largest usable errors', worst);
writeFileSync('eval/bench-results.json', JSON.stringify({ date: new Date().toISOString().slice(0, 10), overall, byCondition: byCond, rows }, null, 1));
