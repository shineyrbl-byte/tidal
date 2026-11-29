import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandpass, countBreaths, estimate, spectralRate } from '../src/dsp.ts';

const FS = 30;
// Seeded PRNG so tests are deterministic
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

/** Breathing-like signal: rate jitter, amplitude wobble, drift, noise, optional pause. */
function breath(bpm: number, secs: number, o: { jitter?: number; noise?: number; drift?: number; seed?: number; pause?: [number, number] } = {}) {
  const r = rng(o.seed ?? 1), n = secs * FS, x = new Float64Array(n);
  let phase = 0, f = bpm / 60;
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    f += (bpm / 60 - f) * 0.02 + (o.jitter ?? 0) * gauss(r) * 0.01; // slow random walk around the true rate
    const paused = o.pause && t >= o.pause[0] && t < o.pause[1];
    if (!paused) phase += 2 * Math.PI * f / FS;
    const amp = 1 + 0.2 * Math.sin(2 * Math.PI * 0.05 * t);
    x[i] = amp * Math.sin(phase) * (paused ? 0.1 : 1) + (o.drift ?? 0) * t + (o.noise ?? 0) * gauss(r);
  }
  return x;
}

test('clean sinusoids: both estimators within 1 bpm across the range', () => {
  for (const bpm of [12, 25, 40, 50, 60, 75]) {
    const x = bandpass(breath(bpm, 60), FS);
    assert.ok(Math.abs(spectralRate(x, FS).bpm - bpm) < 1, `spectral ${bpm}`);
    assert.ok(Math.abs(countBreaths(x, FS).bpm - bpm) < 1, `count ${bpm}`);
  }
});

test('noisy, drifting, jittery breathing: estimate within 2 bpm and quality not poor', () => {
  for (const [bpm, seed] of [[32, 2], [44, 3], [55, 4], [66, 5]]) {
    const e = estimate(breath(bpm, 60, { noise: 0.35, drift: 0.02, jitter: 0.6, seed }), FS);
    assert.ok(Math.abs(e.bpm - bpm) <= 2, `${bpm}: got ${e.bpm.toFixed(1)}`);
    assert.notEqual(e.quality, 'poor', `${bpm}: ${e.reasons.join(' ')}`);
  }
});

test('breath count over 60 s matches the true number of breaths (±1)', () => {
  const e = estimate(breath(48, 60), FS);
  assert.ok(Math.abs(e.breaths - 48) <= 1, `breaths ${e.breaths}`);
});

test('pure noise is flagged poor', () => {
  const r = rng(9);
  const noise = Float64Array.from({ length: 60 * FS }, () => gauss(r));
  assert.equal(estimate(noise, FS).quality, 'poor');
});

test('a long pause makes the rhythm irregular and is reported', () => {
  const e = estimate(breath(40, 60, { pause: [20, 32] }), FS);
  assert.ok(e.cv > 0.3 || e.quality !== 'good', 'pause should reduce quality');
});
