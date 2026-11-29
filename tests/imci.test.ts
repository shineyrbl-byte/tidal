import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, threshold } from '../src/imci.ts';

test('WHO fast-breathing thresholds by age', () => {
  assert.equal(threshold(1), 60);
  assert.equal(threshold(2), 50);
  assert.equal(threshold(11.9), 50);
  assert.equal(threshold(12), 40);
  assert.equal(threshold(59), 40);
});

test('danger signs refer regardless of rate', () => {
  const c = classify({ ageMonths: 24, bpm: 30, quality: 'good', dangers: ['chest-indrawing'] });
  assert.equal(c.level, 'refer');
  assert.match(c.why[0], /chest indrawing/);
});

test('fast breathing → treat (2-59 months), refer (under 2 months)', () => {
  assert.equal(classify({ ageMonths: 6, bpm: 56, quality: 'good', dangers: [] }).level, 'treat');
  assert.equal(classify({ ageMonths: 30, bpm: 44, quality: 'good', dangers: [] }).level, 'treat');
  assert.equal(classify({ ageMonths: 1, bpm: 64, quality: 'good', dangers: [] }).level, 'refer');
});

test('normal rate → home care; same rate is fast for a younger child', () => {
  assert.equal(classify({ ageMonths: 30, bpm: 36, quality: 'good', dangers: [] }).level, 'home');
  assert.equal(classify({ ageMonths: 18, bpm: 45, quality: 'good', dangers: [] }).level, 'treat');
  assert.equal(classify({ ageMonths: 8, bpm: 45, quality: 'good', dangers: [] }).level, 'home');
});

test('poor quality or borderline-with-fair-signal → recount', () => {
  assert.equal(classify({ ageMonths: 30, bpm: 50, quality: 'poor', dangers: [] }).level, 'recount');
  assert.equal(classify({ ageMonths: 30, bpm: 41, quality: 'fair', dangers: [] }).level, 'recount');
  assert.equal(classify({ ageMonths: 30, bpm: 41, quality: 'good', dangers: [] }).level, 'treat');
  assert.equal(classify({ ageMonths: 30, bpm: null, dangers: [] }).level, 'recount');
});

test('over-5 warning', () => {
  assert.match(classify({ ageMonths: 72, bpm: 20, quality: 'good', dangers: [] }).why[0], /under 5/);
});
