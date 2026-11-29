import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MotionTracker, movementShare } from '../src/motion.ts';
import { synthVideo } from '../src/synth.ts';
import { estimate, rhythmScore } from '../src/dsp.ts';

function measure(opts: Parameters<typeof synthVideo>[0]) {
  const v = synthVideo(opts);
  const tr = new MotionTracker(v.w, v.h, v.roi);
  v.frames.forEach((f, i) => tr.push(f, i / v.fps));
  return { e: estimate(tr.signal((x) => rhythmScore(x, tr.fps())), tr.fps()), v, tr };
}

test('clean synthetic chest: rate within 2 bpm across infant-to-child range', () => {
  for (const bpm of [28, 42, 55, 68]) {
    const { e } = measure({ bpm, secs: 30, seed: bpm });
    assert.ok(Math.abs(e.bpm - bpm) <= 2, `${bpm}: got ${e.bpm.toFixed(1)} (${e.quality})`);
  }
});

test('noise + flicker + shake: still within 3 bpm', () => {
  const { e } = measure({ bpm: 48, secs: 30, noise: 4, flicker: 0.04, shake: 0.15, jitter: 0.5, seed: 7 });
  assert.ok(Math.abs(e.bpm - 48) <= 3, `got ${e.bpm.toFixed(1)} ${e.reasons.join(' ')}`);
});

test('movement is detected', () => {
  const { tr } = measure({ bpm: 40, secs: 20, moveAt: [8, 12], seed: 3 });
  assert.ok(movementShare(tr.global) > 0.1, `movement share ${movementShare(tr.global)}`);
  const still = measure({ bpm: 40, secs: 20, seed: 3 }).tr;
  assert.ok(movementShare(still.global) < 0.05);
});

test('regression: heavy sensor noise gives the true rate, not a keyframe artefact (20/min) or a harmonic', () => {
  for (const [bpm, seed] of [[48, 7], [28, 11], [62, 13]]) {
    const { e } = measure({ bpm, secs: 30, noise: 4, seed });
    assert.ok(Math.abs(e.bpm - bpm) <= 2, `${bpm}: got ${e.bpm.toFixed(1)} (${e.quality})`);
  }
});

test('child movement forces a recount instead of a wrong rate', async () => {
  const { analyse } = await import('../src/analyse.ts');
  const v = synthVideo({ bpm: 36, secs: 40, moveAt: [20, 24], noise: 2, seed: 5 });
  const tr = new MotionTracker(v.w, v.h, v.roi);
  v.frames.forEach((f, i) => tr.push(f, i / v.fps));
  const a = analyse(tr);
  assert.equal(a.quality, 'poor', `moved ${a.moved}`);
  assert.match(a.reasons[0], /moved/);
});
