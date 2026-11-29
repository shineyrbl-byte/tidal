// Synthetic breathing video: a textured "chest" that rises and falls at a known rate, with realistic nuisances.
// Used for unit tests, the accuracy bench (eval/bench.ts) and the in-app practice mode.

export interface SynthOpts {
  w?: number; h?: number; fps?: number; secs?: number;
  bpm: number; amp?: number;          // breathing amplitude, pixels
  jitter?: number;                    // breath-to-breath rate variability (0..1)
  noise?: number;                     // sensor noise, grey levels (0..255)
  flicker?: number;                   // lighting flicker amplitude (0..1), 50/100 Hz aliasing + slow drift
  shake?: number;                     // hand-held camera shake, pixels
  moveAt?: [number, number];          // child moves (big displacement) between these seconds
  seed?: number;
}

export function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

/** A smooth random texture (sum of soft blobs) so optical flow has something to track, like clothing folds. */
function texture(w: number, h: number, r: () => number): Float32Array {
  const T = new Float32Array(w * h).fill(110);
  for (let k = 0; k < 60; k++) {
    const cx = r() * w, cy = r() * h, s = 2 + r() * 6, a = (r() - 0.5) * 120;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) T[y * w + x] += a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
  }
  return T;
}

function sample(T: Float32Array, w: number, h: number, x: number, y: number): number {
  x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * w + x0;
  return T[i] * (1 - fx) * (1 - fy) + T[i + 1] * fx * (1 - fy) + T[i + w] * (1 - fx) * fy + T[i + w + 1] * fx * fy;
}

export interface SynthVideo { frames: Float32Array[]; fps: number; w: number; h: number; trueBreaths: number; roi: { x: number; y: number; w: number; h: number } }

/** Streaming generator: frame by frame, so the in-app practice mode can run in real time without pre-rendering. */
export class SynthStream {
  readonly w: number; readonly h: number; readonly fps: number;
  readonly roi: { x: number; y: number; w: number; h: number };
  private T: Float32Array; private r: () => number; private o: SynthOpts;
  private phase = 0; private f: number; private sx = 0; private sy = 0; private n = 0;
  constructor(o: SynthOpts) {
    this.o = o; this.w = o.w ?? 96; this.h = o.h ?? 72; this.fps = o.fps ?? 30; this.r = rng(o.seed ?? 1);
    this.T = texture(this.w + 20, this.h + 20, this.r);
    this.roi = { x: Math.round(this.w * 0.2), y: Math.round(this.h * 0.2), w: Math.round(this.w * 0.6), h: Math.round(this.h * 0.6) };
    this.f = o.bpm / 60;
  }
  get breaths() { return Math.round(this.phase / (2 * Math.PI)); }
  next(): Float32Array {
    const { o, r, w, h, roi, fps } = this, t = this.n++ / fps;
    this.f += (o.bpm / 60 - this.f) * 0.03 + (o.jitter ?? 0) * gauss(r) * 0.012;
    this.phase += (2 * Math.PI * this.f) / fps;
    const breathe = (o.amp ?? 0.6) * (0.5 - 0.5 * Math.cos(this.phase));
    this.sx = this.sx * 0.9 + (o.shake ?? 0) * gauss(r) * 0.3; this.sy = this.sy * 0.9 + (o.shake ?? 0) * gauss(r) * 0.3;
    const moving = o.moveAt && t >= o.moveAt[0] && t < o.moveAt[1] ? 6 * Math.sin(2 * Math.PI * 1.3 * t) : 0;
    const light = 1 + (o.flicker ?? 0) * (0.6 * Math.sin(2 * Math.PI * 0.07 * t) + 0.4 * Math.sin(2 * Math.PI * 9.7 * t));
    const F = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inChest = x >= roi.x && x < roi.x + roi.w && y >= roi.y && y < roi.y + roi.h;
      const wgt = inChest ? Math.sin((Math.PI * (x - roi.x)) / roi.w) : 0;
      const v = sample(this.T, w + 20, h + 20, x + 10 + this.sx + moving, y + 10 + this.sy - wgt * breathe + moving * 0.5);
      F[y * w + x] = v * light + (o.noise ?? 0) * gauss(r);
    }
    return F;
  }
}

export function synthVideo(o: SynthOpts): SynthVideo {
  const s = new SynthStream(o), secs = o.secs ?? 60;
  const frames = Array.from({ length: s.fps * secs }, () => s.next());
  return { frames, fps: s.fps, w: s.w, h: s.h, roi: s.roi, trueBreaths: s.breaths };
}
