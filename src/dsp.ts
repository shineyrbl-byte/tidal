// Breathing-signal processing: band-pass, spectral rate, peak counting, and a quality verdict.
// Pure functions on plain arrays, so they run the same in the browser and in tests.

export const BAND = { lo: 0.15, hi: 1.6 }; // Hz: 9 to 96 breaths/min covers newborns to adults at rest

// ---------- filters (RBJ biquads, applied forward + backward for zero phase) ----------
type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

function biquad(kind: 'lp' | 'hp', f: number, fs: number, q = Math.SQRT1_2): Biquad {
  const w = (2 * Math.PI * f) / fs, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b = kind === 'lp' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function run(x: Float64Array, c: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = x[0], x2 = x[0], y1 = x[0] * (c.b0 + c.b1 + c.b2) / (1 + c.a1 + c.a2) || 0, y2 = y1;
  for (let i = 0; i < x.length; i++) {
    const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

const reverse = (x: Float64Array) => Float64Array.from(x).reverse();
const filtfilt = (x: Float64Array, c: Biquad) => reverse(run(reverse(run(x, c)), c));

export function detrend(x: ArrayLike<number>): Float64Array {
  const n = x.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += x[i]; sxx += i * i; sxy += i * x[i]; }
  const k = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1), m = (sy - k * sx) / n;
  return Float64Array.from({ length: n }, (_, i) => x[i] - (k * i + m));
}

/** Zero-phase band-pass: 2× high-pass + 2× low-pass biquads (4th order each way). */
export function bandpass(x: ArrayLike<number>, fs: number, lo = BAND.lo, hi = BAND.hi): Float64Array {
  let y = detrend(x);
  const hp = biquad('hp', lo, fs), lp = biquad('lp', Math.min(hi, fs * 0.45), fs);
  y = filtfilt(filtfilt(y, hp), hp);
  return filtfilt(filtfilt(y, lp), lp);
}

// ---------- spectrum ----------
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k);
      const ur = re[i + k], ui = im[i + k];
      const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
      re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
    }
  }
}

export interface Spectral { bpm: number; snr: number; conc: number }
/** Dominant breathing frequency (Hann window, zero-padded FFT, parabolic peak interpolation). */
export function spectralRate(x: ArrayLike<number>, fs: number): Spectral {
  const n = 1 << Math.ceil(Math.log2(Math.max(x.length * 8, 1024)));
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1)));
  fft(re, im);
  const p = (k: number) => re[k] ** 2 + im[k] ** 2;
  const k0 = Math.max(1, Math.floor((BAND.lo * n) / fs)), k1 = Math.min(n / 2 - 1, Math.ceil((BAND.hi * n) / fs));
  let best = k0; const pw: number[] = [];
  for (let k = k0; k <= k1; k++) { pw.push(p(k)); if (p(k) > p(best)) best = k; }
  const a = p(best - 1), b = p(best), c = p(best + 1);
  const shift = (a - 2 * b + c) ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
  const median = [...pw].sort((u, v) => u - v)[Math.floor(pw.length / 2)] || 1e-12;
  // Concentration: share of in-band power within ±12% of the peak frequency. Breathing ≈ one dominant rhythm; noise is spread out.
  const total = pw.reduce((u, v) => u + v, 0) || 1e-12;
  const w = Math.max(1, Math.round(best * 0.12));
  let near = 0; for (let k = Math.max(k0, best - w); k <= Math.min(k1, best + w); k++) near += p(k);
  let bpm = ((best + shift) * fs * 60) / n;
  return { bpm, snr: b / median, conc: Math.min(1, near / total) };
}

// ---------- peak counting ----------
export interface Count { peaks: number[]; bpm: number; cv: number }
/** Breath-by-breath counting: upward zero-crossings with hysteresis, each breath marked at its peak.
 *  Run on a signal narrowed around the breathing rhythm, this is robust to sensor noise. */
export function countBreaths(x: ArrayLike<number>, fs: number, maxBpm = 110): Count {
  const n = x.length, minGap = Math.round((60 / maxBpm) * fs);
  let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i]; rms = Math.sqrt(rms / (n || 1));
  const hyst = 0.2 * rms;
  const peaks: number[] = [];
  let state: 'low' | 'high' = x[0] > 0 ? 'high' : 'low', peakAt = -1;
  for (let i = 1; i < n; i++) {
    if (state === 'low' && x[i] > hyst) { state = 'high'; peakAt = i; }
    else if (state === 'high') {
      if (peakAt >= 0 && x[i] > x[peakAt]) peakAt = i;
      if (x[i] < -hyst) {
        if (peakAt >= 0 && (!peaks.length || peakAt - peaks[peaks.length - 1] >= minGap)) peaks.push(peakAt);
        state = 'low'; peakAt = -1;
      }
    }
  }
  const iv = peaks.slice(1).map((p, i) => (p - peaks[i]) / fs);
  const mean = iv.reduce((s, v) => s + v, 0) / (iv.length || 1);
  const sd = Math.sqrt(iv.reduce((s, v) => s + (v - mean) ** 2, 0) / (iv.length || 1));
  return { peaks, bpm: iv.length ? 60 / mean : 0, cv: mean ? sd / mean : 1 };
}

// ---------- combined estimate ----------
// Thresholds calibrated on synthetic breathing vs pure noise (tests/dsp.test.ts, eval/bench.ts).
export const CONC_GOOD = 0.45, CONC_FAIR = 0.3, CV_GOOD = 0.22, CV_FAIR = 0.3;
export type Quality = 'good' | 'fair' | 'poor';
export interface Estimate { bpm: number; spectral: number; counted: number; breaths: number; snr: number; conc: number; cv: number; agree: boolean; quality: Quality; reasons: string[] }

export function estimate(raw: ArrayLike<number>, fs: number): Estimate {
  const x = bandpass(raw, fs);
  const s = spectralRate(x, fs);
  // Rate-adaptive band before counting (0.5×–1.8× the dominant rhythm): drops drift below and noise above.
  const f0 = s.bpm / 60;
  const xc = bandpass(raw, fs, Math.max(BAND.lo, 0.5 * f0), Math.min(BAND.hi, Math.max(0.5, 1.8 * f0)));
  const c = countBreaths(xc, fs);
  const agree = c.bpm > 0 && Math.abs(s.bpm - c.bpm) <= Math.max(4, 0.12 * s.bpm);
  const reasons: string[] = [];
  if (!agree) reasons.push(`Spectral (${s.bpm.toFixed(0)}) and counted (${c.bpm.toFixed(0)}) rates disagree.`);
  if (s.conc < CONC_FAIR) reasons.push('No clear breathing rhythm: frame the chest or tummy closer, with steady light.');
  if (c.cv > CV_FAIR) reasons.push('Very irregular rhythm: the child may have moved, cried or paused.');
  const quality: Quality = agree && s.conc >= CONC_GOOD && c.cv <= CV_GOOD ? 'good' : agree && s.conc >= CONC_FAIR && c.cv <= CV_FAIR ? 'fair' : 'poor';
  // The count is what a health worker would do by hand; prefer it when the two agree, else the spectral estimate.
  const bpm = agree ? c.bpm : s.bpm;
  return { bpm, spectral: s.bpm, counted: c.bpm, breaths: c.peaks.length, snr: s.snr, conc: s.conc, cv: c.cv, agree, quality, reasons };
}

/** How breathing-like a raw trace is (spectral concentration after band-pass): used to pick the best component. */
export function rhythmScore(raw: ArrayLike<number>, fs: number): number {
  return raw.length > fs * 4 ? spectralRate(bandpass(raw, fs), fs).conc : 0;
}
