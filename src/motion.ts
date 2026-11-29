// Video → breathing signal. Works on small grayscale frames (e.g. 96×72) so it runs in real time on cheap phones.
// Per block: vertical optical flow (1-D Lucas–Kanade) between consecutive frames, integrated into a displacement trace.
// Blocks are fused with PCA (first principal component), so the blocks that move with breathing dominate.

// Keyframe refresh: every 7–9 s at irregular intervals. A fixed 3 s refresh left a step every 3 s, a fake 20/min rhythm.
// 7–9 s puts any residual step below the breathing band (< 9/min), and the jitter keeps it from forming a spectral line.
const nextKeyGap = (i: number) => 7 + 2 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;

export interface Roi { x: number; y: number; w: number; h: number } // in frame pixels

export class MotionTracker {
  private prev: Float32Array | null = null;
  private key: Float32Array | null = null;   // keyframe: displacement is measured against it, not integrated frame-to-frame
  private keyAt = 0;
  private keyN = 0;
  private keyGap = nextKeyGap(0);
  private base: Float64Array = new Float64Array(0);
  private bgBase: Float64Array = new Float64Array(0);
  private refMean = 0;
  private disp: Float64Array;
  private bgDisp: Float64Array;
  readonly series: number[][];      // per-block displacement over time (chest region)
  readonly background: number[][];  // displacement of blocks outside the chest region: camera shake reference
  readonly global: number[] = [];   // mean |frame difference| across the whole frame: movement / shake detector
  readonly times: number[] = [];
  private blocks: Roi[] = [];
  private bgBlocks: Roi[] = [];

  readonly w: number;
  readonly h: number;

  constructor(w: number, h: number, roi: Roi, grid = 6) {
    this.w = w; this.h = h;
    const bw = Math.floor(roi.w / grid), bh = Math.floor(roi.h / grid);
    for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++)
      this.blocks.push({ x: roi.x + gx * bw, y: roi.y + gy * bh, w: bw, h: bh });
    // Reference blocks in the left and right margins (outside the chest box) see camera shake but not breathing.
    const mw = Math.max(4, Math.floor(roi.x * 0.8)), mh = Math.floor(h / 4);
    for (const x of [1, w - mw - 1]) for (let k = 0; k < 3; k++) if (mw >= 4) this.bgBlocks.push({ x, y: Math.floor(h / 8) + k * mh, w: mw, h: mh });
    this.disp = new Float64Array(this.blocks.length);
    this.bgDisp = new Float64Array(this.bgBlocks.length);
    this.base = new Float64Array(this.blocks.length);
    this.bgBase = new Float64Array(this.bgBlocks.length);
    this.series = this.blocks.map(() => []);
    this.background = this.bgBlocks.map(() => []);
  }

  private flow(b: Roi, frame: Float32Array, prev: Float32Array): number {
    const w = this.w;
    let num = 0, den = 0;
    for (let y = Math.max(1, b.y); y < Math.min(this.h - 1, b.y + b.h); y++) for (let x = b.x; x < b.x + b.w; x++) {
      const i = y * w + x;
      const iy = (frame[i + w] - frame[i - w]) * 0.5 + (prev[i + w] - prev[i - w]) * 0.5;
      const it = frame[i] - prev[i];
      num += iy * it; den += iy * iy;
    }
    // I(y - d) ≈ I - d·Iy  ⇒  d ≈ -It/Iy (least squares).
    return den > 1e-6 ? -num / den : 0;
  }

  push(raw: Float32Array, t: number) {
    // Normalise brightness to the first frame, so lighting flicker is not mistaken for motion.
    let m = 0; for (let i = 0; i < raw.length; i += 3) m += raw[i]; m /= Math.ceil(raw.length / 3);
    if (!this.refMean) this.refMean = m || 1;
    const k = this.refMean / (m || 1);
    const frame = k === 1 ? raw : raw.map((v) => v * k);
    const { prev } = this;
    if (prev) {
      let g = 0;
      for (let i = 0; i < frame.length; i += 7) g += Math.abs(frame[i] - prev[i]);
      this.global.push(g / Math.ceil(frame.length / 7));
      // Displacement = offset at the last keyframe + flow(keyframe → this frame). Integrating frame-to-frame flow would
      // turn sensor noise into a random walk that swamps breathing; against a keyframe the noise stays white.
      const key = this.key!;
      this.blocks.forEach((b, j) => { this.disp[j] = this.base[j] + this.flow(b, frame, key); this.series[j].push(this.disp[j]); });
      this.bgBlocks.forEach((b, j) => { this.bgDisp[j] = this.bgBase[j] + this.flow(b, frame, key); this.background[j].push(this.bgDisp[j]); });
      if (t - this.keyAt >= this.keyGap) { this.key = frame; this.keyAt = t; this.keyGap = nextKeyGap(++this.keyN); this.base.set(this.disp); this.bgBase.set(this.bgDisp); }
      this.times.push(t);
    }
    else { this.key = frame; this.keyAt = t; }
    this.prev = frame;
  }

  /** Frames per second actually achieved (camera frame rates vary). */
  fps(): number {
    const n = this.times.length;
    return n > 1 ? (n - 1) / (this.times[n - 1] - this.times[0]) : 30;
  }

  /** Fused breathing signal: chest-block traces minus camera motion, then the most rhythmic principal component. */
  signal(score?: (x: Float64Array) => number): Float64Array {
    const n = this.series[0]?.length ?? 0;
    const cam = new Float64Array(n);
    if (this.background.length) for (let t = 0; t < n; t++) {
      const v = this.background.map((s) => s[t]).sort((a, b) => a - b);
      cam[t] = v[Math.floor(v.length / 2)]; // median: robust to a background block that catches the child's arm
    }
    const corrected = this.series.map((s) => s.map((v, t) => v - cam[t]));
    // Default to the first component; switch only when another is clearly more rhythmic (camera artefacts can win on variance).
    const comps = components(corrected, 3);
    if (!score) return comps[0];
    const s0 = score(comps[0]);
    return comps.slice(1).reduce((best, c) => (score(c) > Math.max(s0 * 1.25, s0 + 0.15) && score(c) > score(best) ? c : best), comps[0]);
  }
}

export function firstComponent(series: number[][]): Float64Array { return components(series, 1)[0]; }

/** Top-k principal components (power iteration with deflation), as time series. */
export function components(series: number[][], k: number): Float64Array[] {
  const B = series.length, n = series[0]?.length ?? 0;
  if (!n) return [new Float64Array(0)];
  const X = series.map((s) => { const m = s.reduce((a, v) => a + v, 0) / n; return s.map((v) => v - m); });
  // Covariance (B×B) then power iteration.
  const C = Array.from({ length: B }, () => new Float64Array(B));
  for (let i = 0; i < B; i++) for (let j = i; j < B; j++) {
    let s = 0; for (let t = 0; t < n; t++) s += X[i][t] * X[j][t];
    C[i][j] = C[j][i] = s / n;
  }
  const result: Float64Array[] = [];
  for (let c = 0; c < Math.min(k, B); c++) {
    let v = new Float64Array(B).map((_, i) => 1 / Math.sqrt(B) + (i === c ? 0.1 : 0));
    let lambda = 0;
    for (let it = 0; it < 60; it++) {
      const u = new Float64Array(B);
      for (let i = 0; i < B; i++) for (let j = 0; j < B; j++) u[i] += C[i][j] * v[j];
      lambda = Math.hypot(...u); v = u.map((x) => x / (lambda || 1));
    }
    const out = new Float64Array(n);
    for (let t = 0; t < n; t++) { let s = 0; for (let i = 0; i < B; i++) s += v[i] * X[i][t]; out[t] = s; }
    result.push(out);
    for (let i = 0; i < B; i++) for (let j = 0; j < B; j++) C[i][j] -= lambda * v[i] * v[j]; // deflate
  }
  return result;
}

/** Fraction of frames with large whole-frame change (child moved / camera shook).
 *  Robust threshold: median + 6 × MAD of the frame-difference energy, so sensor noise doesn't hide movement. */
export function movementShare(global: number[], fps = 30): number {
  if (global.length < 10) return 0;
  const sorted = [...global].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const mad = [...global].map((g) => Math.abs(g - med)).sort((a, b) => a - b)[Math.floor(global.length / 2)] * 1.4826;
  const thr = Math.max(med + 6 * mad, med * 1.5 + 0.5);
  // A movement is an episode, not single frames: mark ±0.5 s around every spike.
  const pad = Math.round(fps / 2), moved = new Uint8Array(global.length);
  global.forEach((g, i) => { if (g > thr) for (let j = Math.max(0, i - pad); j <= Math.min(global.length - 1, i + pad); j++) moved[j] = 1; });
  return moved.reduce((a, b) => a + b, 0) / global.length;
}
