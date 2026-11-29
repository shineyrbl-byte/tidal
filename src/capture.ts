// Frame sources → small grayscale frames for the tracker: live camera, a recorded video file, or the practice simulator.
export const FW = 96, FH = 72;

const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
if (canvas) { canvas.width = FW; canvas.height = FH; }
const ctx = canvas?.getContext('2d', { willReadFrequently: true }) ?? null;

/** Draw the centre of a video (cover-cropped to 4:3) into a 96×72 grayscale frame. */
export function grab(src: CanvasImageSource, sw: number, sh: number): Float32Array {
  const target = 4 / 3; let cw = sw, ch = sh;
  if (sw / sh > target) cw = sh * target; else ch = sw / target;
  ctx!.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, FW, FH);
  const d = ctx!.getImageData(0, 0, FW, FH).data, out = new Float32Array(FW * FH);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return out;
}

type OnFrame = (f: Float32Array, t: number) => void;

/** Calls onFrame for every decoded video frame (requestVideoFrameCallback where available). */
export function pump(video: HTMLVideoElement, onFrame: OnFrame): () => void {
  let stop = false;
  const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number };
  if (v.requestVideoFrameCallback) {
    const tick = (_: number, meta: { mediaTime: number }) => {
      if (stop) return;
      if (video.videoWidth) onFrame(grab(video, video.videoWidth, video.videoHeight), meta.mediaTime);
      v.requestVideoFrameCallback!(tick);
    };
    v.requestVideoFrameCallback(tick);
  } else {
    let last = -1;
    const loop = () => {
      if (stop) return;
      if (video.videoWidth && video.currentTime !== last) { last = video.currentTime; onFrame(grab(video, video.videoWidth, video.videoHeight), video.currentTime); }
      requestAnimationFrame(loop);
    };
    loop();
  }
  return () => { stop = true; };
}

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
  video.srcObject = stream; video.muted = true; video.playsInline = true;
  await video.play();
  return stream;
}
