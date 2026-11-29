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

export function synthVideo(o: SynthOpts): SynthVideo {
  const w = o.w ?? 96, h = o.h ?? 72, fps = o.fps ?? 30, secs = o.secs ?? 60, r = rng(o.seed ?? 1);
  const T = texture(w + 20, h + 20, r);
  const roi = { x: Math.round(w * 0.2), y: Math.round(h * 0.2), w: Math.round(w * 0.6), h: Math.round(h * 0.6) };
  const frames: Float32Array[] = [];
  let phase = 0, f = o.bpm / 60, sx = 0, sy = 0;
  for (let n = 0; n < fps * secs; n++) {
    const t = n / fps;
    f += (o.bpm / 60 - f) * 0.03 + (o.jitter ?? 0) * gauss(r) * 0.012;
    phase += (2 * Math.PI * f) / fps;
    const breathe = (o.amp ?? 0.6) * (0.5 - 0.5 * Math.cos(phase)); // chest rises (0..amp px)
    sx = sx * 0.9 + (o.shake ?? 0) * gauss(r) * 0.3; sy = sy * 0.9 + (o.shake ?? 0) * gauss(r) * 0.3;
    const moving = o.moveAt && t >= o.moveAt[0] && t < o.moveAt[1] ? 6 * Math.sin(2 * Math.PI * 1.3 * t) : 0;
    const light = 1 + (o.flicker ?? 0) * (0.6 * Math.sin(2 * Math.PI * 0.07 * t) + 0.4 * Math.sin(2 * Math.PI * 9.7 * t));
    const F = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inChest = x >= roi.x && x < roi.x + roi.w && y >= roi.y && y < roi.y + roi.h;
      // Chest region moves with breathing (stronger in the middle), the rest only with shake / movement.
      const wgt = inChest ? Math.sin((Math.PI * (x - roi.x)) / roi.w) : 0;
      const v = sample(T, w + 20, h + 20, x + 10 + sx + moving, y + 10 + sy - wgt * breathe + moving * 0.5);
      F[y * w + x] = v * light + (o.noise ?? 0) * gauss(r);
    }
    frames.push(F);
  }
  return { frames, fps, w, h, roi, trueBreaths: Math.round(phase / (2 * Math.PI)) };
}
