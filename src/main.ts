import './style.css';
import { MotionTracker } from './motion.ts';
import { analyse, type Analysis } from './analyse.ts';
import { bandpass, countBreaths } from './dsp.ts';
import { classify, DANGER_LABEL, ageLabel, type Classification, type DangerSign } from './imci.ts';
import { FW, FH, openCamera, pump } from './capture.ts';
import { SynthStream } from './synth.ts';

type Screen = 'age' | 'danger' | 'mode' | 'measure' | 'tap' | 'result' | 'history';
type Mode = 'camera' | 'video' | 'practice';
interface Visit { at: string; ageMonths: number; bpm: number | null; quality: string; level: string; title: string; dangers: DangerSign[]; method: string }

const ROI = { x: Math.round(FW * 0.2), y: Math.round(FH * 0.2), w: Math.round(FW * 0.6), h: Math.round(FH * 0.6) };
const SECS = 60;
const DANGERS = Object.keys(DANGER_LABEL) as DangerSign[];
const store = {
  load: (): Visit[] => { try { return JSON.parse(localStorage.getItem('tidal.visits') ?? '[]'); } catch { return []; } },
  save: (v: Visit[]) => { try { localStorage.setItem('tidal.visits', JSON.stringify(v.slice(-200))); } catch { /* private mode */ } },
};

const S = {
  screen: 'age' as Screen,
  ageMonths: null as number | null,
  dangers: {} as Partial<Record<DangerSign, boolean>>,
  mode: 'camera' as Mode,
  practiceBpm: 48,
  running: false,
  elapsed: 0,
  live: null as Analysis | null,
  analysis: null as Analysis | null,
  tapBpm: null as number | null,
  method: '',
  result: null as Classification | null,
  error: '',
  visits: store.load(),
};

let tracker: MotionTracker | null = null;
let stopSource: (() => void) | null = null;
let stream: MediaStream | null = null;
let liveTimer = 0;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const AGES: { m: number; label: string; sub: string }[] = [
  { m: 1, label: 'Under 2 months', sub: 'fast breathing: 60 or more' },
  { m: 6, label: '2 to 11 months', sub: 'fast breathing: 50 or more' },
  { m: 24, label: '1 to 5 years', sub: 'fast breathing: 40 or more' },
];
const band = (m: number) => (m < 2 ? 0 : m < 12 ? 1 : 2);
const stepsBar = (n: number) => `<div class="steps">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;

// ---------- screens ----------
function viewAge(): string {
  const m = S.ageMonths;
  return `${stepsBar(1)}<section class="card">
    <h2>How old is the child?</h2>
    <p class="sub">For a child with cough or difficult breathing. The fast-breathing threshold depends on age (WHO).</p>
    <div class="ages">${AGES.map((a, i) => `<button class="age ${m != null && band(m) === i ? 'on' : ''}" data-act="age" data-m="${a.m}"><b>${a.label}</b><span>${a.sub}</span></button>`).join('')}</div>
    ${m != null && m >= 2 ? `<div class="months"><span class="muted">Exact age</span><input type="range" min="${m < 12 ? 2 : 12}" max="${m < 12 ? 11 : 59}" value="${m}" data-act="months" aria-label="Age in months"/><b id="mlabel">${m} mo</b></div>` : ''}
    <button class="btn primary mt" data-act="go" data-s="danger" ${m == null ? 'disabled' : ''}>Next: danger signs</button>
  </section>`;
}

function viewDanger(): string {
  const all = DANGERS.every((d) => S.dangers[d] !== undefined);
  const any = DANGERS.some((d) => S.dangers[d]);
  return `${stepsBar(2)}<section class="card">
    <h2>Check for danger signs</h2>
    <p class="sub">Any one of these means severe illness: refer urgently, whatever the breathing rate.</p>
    <div class="checks">${DANGERS.map((d) => `<div class="check"><span>${esc(DANGER_LABEL[d])}</span><div class="yn" role="group" aria-label="${esc(DANGER_LABEL[d])}">
      <button class="yes ${S.dangers[d] === true ? 'on' : ''}" data-act="danger" data-d="${d}" data-v="1">Yes</button><button class="no ${S.dangers[d] === false ? 'on' : ''}" data-act="danger" data-d="${d}" data-v="0">No</button></div></div>`).join('')}</div>
    <div class="row mt"><button class="btn" data-act="none">None of these</button>
      ${any ? `<button class="btn danger" data-act="refer">See referral advice</button>` : `<button class="btn primary" data-act="go" data-s="mode" ${all ? '' : 'disabled'}>Next: count breaths</button>`}</div>
  </section>`;
}

function viewMode(): string {
  return `${stepsBar(3)}<section class="card">
    <h2>Count breaths for one minute</h2>
    <p class="sub">Best while the child is calm: sleeping, feeding or held. Lift clothing if it's loose, or keep a fitted top on.</p>
    <div class="modes">
      <button class="mode big" data-act="mode" data-m="camera"><b>📷 Use the camera</b><span>Point at the chest or tummy for 60 s. Video stays on this phone.</span></button>
      <button class="mode" data-act="tapmode"><b>👆 Tap each breath</b><span>Watch and tap for 60 s</span></button>
      <label class="mode" style="cursor:pointer"><b>🎞 Analyse a video</b><span>A clip you recorded (≥ 30 s)</span><input type="file" accept="video/*" class="sr" data-act="file"/></label>
      <button class="mode" data-act="mode" data-m="practice" style="grid-column: span 2"><b>🧪 Practice mode</b><span>A simulated chest breathing at
        <select data-act="pbpm" aria-label="Practice rate">${[28, 36, 44, 48, 54, 62].map((b) => `<option ${b === S.practiceBpm ? 'selected' : ''}>${b}</option>`).join('')}</select> /min, to learn the tool</span></button>
    </div>
  </section>`;
}

function viewMeasure(): string {
  const left = Math.max(0, SECS - Math.floor(S.elapsed));
  const l = S.live;
  return `${stepsBar(3)}<section class="card">
    <div class="stage">${S.mode === 'practice' ? '<canvas class="sim" id="sim" width="96" height="72"></canvas>' : '<video id="vid" playsinline muted></video>'}
      <div class="box"></div><div class="timer">${S.running ? `${left}s` : 'ready'}</div>
      <div class="hint">${S.mode === 'practice' ? `Simulated chest, ${S.practiceBpm}/min` : 'Fit the chest or tummy inside the box. Hold the phone steady.'}</div></div>
    <div class="live"><div class="num" id="num">${l && S.elapsed > 10 ? Math.round(l.bpm) : '–'}<small>breaths/min</small></div><canvas class="wave" id="wave"></canvas></div>
    <div class="bar"><i id="prog" style="width:${(Math.min(S.elapsed, SECS) / SECS) * 100}%"></i></div>
    <p class="muted" id="qual" style="margin:8px 0 0">${l ? qualityLine(l) : 'Starting…'}</p>
    ${S.error ? `<p class="note err">${esc(S.error)}</p>` : ''}
    <div class="row mt"><button class="btn" data-act="cancel">Cancel</button><button class="btn" data-act="finish" ${S.elapsed >= 30 ? '' : 'disabled'}>Finish early</button></div>
  </section>`;
}

function qualityLine(a: Analysis): string {
  const q = { good: 'Strong, steady breathing signal', fair: 'Usable signal: keep still', poor: 'Weak or unsteady signal' }[a.quality];
  return `<span class="q ${a.quality}">${a.quality}</span> ${q}${a.reasons[0] ? ` · ${esc(a.reasons[0])}` : ''}`;
}

let taps: number[] = [];
function viewTap(): string {
  const n = taps.length, secs = n ? (performance.now() - taps[0]) / 1000 : 0;
  return `${stepsBar(3)}<section class="card">
    <h2>Tap once for every breath</h2>
    <p class="sub">Watch the chest or tummy rise. Tap each time it rises, for a full minute.</p>
    <button class="tap" data-act="tap" id="tapbtn">${n ? `${n} breath${n === 1 ? '' : 's'}` : 'Tap to start'}</button>
    <div class="bar"><i id="tprog" style="width:${Math.min(100, (secs / SECS) * 100)}%"></i></div>
    <div class="row mt"><button class="btn" data-act="go" data-s="mode">Back</button><button class="btn primary" data-act="tapdone" ${n >= 3 ? '' : 'disabled'}>Done</button></div>
  </section>`;
}

function viewResult(): string {
  const r = S.result!, a = S.analysis;
  const bpm = S.tapBpm ?? (a ? Math.round(a.bpm) : null);
  return `${stepsBar(4)}<article class="result" aria-live="polite">
    <div class="rhead ${r.level}"><div class="kicker">${esc(S.ageMonths != null ? ageLabel(S.ageMonths) : '')}${bpm != null && r.level !== 'recount' ? ` · ${bpm} breaths/min` : ''}</div><h2>${esc(r.title)}</h2></div>
    ${bpm != null && r.level !== 'recount' ? `<div class="metrics"><div><b>${bpm}</b><span>breaths / min</span></div><div><b>${r.threshold}+</b><span>fast for this age</span></div><div><b>${a ? `<span class="q ${a.quality}">${a.quality}</span>` : 'tap'}</b><span>${a ? `${a.breaths} breaths counted` : 'manual count'}</span></div></div>` : ''}
    ${a ? `<div style="padding:0 12px"><canvas class="wave" id="wave"></canvas></div>` : ''}
    <div class="rbody"><b>What to do</b><ol>${r.actions.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      <ul class="why">${r.why.map((x) => `<li>${esc(x)}</li>`).join('')}${a ? `<li>Camera estimate: ${a.counted.toFixed(0)}/min counted breath-by-breath, ${a.spectral.toFixed(0)}/min from the rhythm${a.agree ? ' (they agree)' : ''}.</li>` : ''}</ul></div>
    <div class="disclaimer">Screening aid for trained health workers, based on WHO IMCI/iCCM. Not a diagnosis. Follow your local protocol.</div>
  </article>
  <div class="row mt"><button class="btn" data-act="recount">Count again</button><button class="btn primary" data-act="save">Save &amp; new child</button></div>`;
}

function viewHistory(): string {
  const v = [...S.visits].reverse();
  return `<section class="card"><h2>Recent checks</h2><p class="sub">Stored only on this phone.</p>
    ${v.length ? `<ul class="hist">${v.map((x) => {
      const due = x.level === 'treat' ? new Date(new Date(x.at).getTime() + 3 * 86400000) : null;
      return `<li><span><span class="dot ${x.level}"></span>${esc(x.title)} <span class="muted">· ${esc(ageLabel(x.ageMonths))}${x.bpm != null ? ` · ${x.bpm}/min` : ''}</span></span><span class="muted">${new Date(x.at).toLocaleDateString()}</span>
      ${due ? `<span class="due">Follow up ${due.toLocaleDateString()}</span>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="muted">No checks saved yet.</p>'}
    <button class="btn mt" data-act="go" data-s="age">New child</button></section>`;
}

// ---------- shell ----------
function render() {
  const body = { age: viewAge, danger: viewDanger, mode: viewMode, measure: viewMeasure, tap: viewTap, result: viewResult, history: viewHistory }[S.screen]();
  document.getElementById('app')!.innerHTML = `<div class="wrap">
    <header class="top"><img src="/icon.svg" alt=""/><h1>Tidal</h1><span class="sp"></span>
      <button class="linkbtn" data-act="go" data-s="history">History${S.visits.length ? ` (${S.visits.length})` : ''}</button></header>
    <main>${body}</main>
    <p class="foot">Tidal counts breathing on this device; nothing is uploaded. Screening aid based on WHO IMCI/iCCM, not a diagnostic device. · <a href="https://github.com/shineyrbl-byte/tidal" target="_blank" rel="noopener">Source & validation</a></p>
  </div>`;
  if (S.screen === 'result' && S.analysis) drawWave(S.analysis);
}

function drawWave(a: Analysis | null, signal?: Float64Array, fps = 30) {
  const c = document.getElementById('wave') as HTMLCanvasElement | null;
  if (!c || !tracker) return;
  const sig = signal ?? tracker.signal();
  if (sig.length < fps * 3) return;
  const x = bandpass(sig, fps);
  const show = Math.min(x.length, Math.round(fps * 20)), start = x.length - show;
  const peaks = new Set(countBreaths(x, fps).peaks);
  const dpr = devicePixelRatio || 1; c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
  const g = c.getContext('2d')!, W = c.width, H = c.height;
  let m = 1e-9; for (let i = start; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  g.clearRect(0, 0, W, H);
  g.strokeStyle = getComputedStyle(document.body).getPropertyValue('--teal') || '#1a8f84'; g.lineWidth = 2.5 * dpr; g.beginPath();
  for (let i = start; i < x.length; i++) { const px = ((i - start) / show) * W, py = H / 2 - (x[i] / m) * H * 0.4; i === start ? g.moveTo(px, py) : g.lineTo(px, py); }
  g.stroke();
  g.fillStyle = '#ffb02e';
  for (let i = start; i < x.length; i++) if (peaks.has(i)) { const px = ((i - start) / show) * W, py = H / 2 - (x[i] / m) * H * 0.4; g.beginPath(); g.arc(px, py, 4 * dpr, 0, 7); g.fill(); }
  void a;
}

// ---------- measuring ----------
async function startMeasure(mode: Mode, file?: File) {
  S.mode = mode; S.screen = 'measure'; S.running = false; S.elapsed = 0; S.live = null; S.analysis = null; S.error = ''; S.tapBpm = null;
  render();
  tracker = new MotionTracker(FW, FH, ROI);
  let t0 = -1;
  const onFrame = (f: Float32Array, t: number) => {
    if (t0 < 0) t0 = t;
    S.running = true; S.elapsed = t - t0;
    tracker!.push(f, t - t0);
    if (S.elapsed >= SECS) finishMeasure();
  };
  try {
    if (mode === 'practice') {
      const sim = new SynthStream({ bpm: S.practiceBpm, noise: 2, jitter: 0.4, seed: Date.now() % 1000 });
      const canvas = document.getElementById('sim') as HTMLCanvasElement, g = canvas.getContext('2d')!, img = g.createImageData(FW, FH);
      const start = performance.now(); let n = 0, stop = false;
      const loop = () => {
        if (stop) return;
        const due = Math.floor(((performance.now() - start) / 1000) * sim.fps);
        while (n <= due) {
          const f = sim.next(); onFrame(f, n / sim.fps); n++;
          if (n > due) { for (let i = 0; i < f.length; i++) { const v = Math.max(0, Math.min(255, f[i])); img.data.set([v * 0.85, v, v * 0.95, 255], i * 4); } g.putImageData(img, 0, 0); }
        }
        requestAnimationFrame(loop);
      };
      loop(); stopSource = () => { stop = true; };
      S.method = `practice (${S.practiceBpm}/min simulated)`;
    } else {
      const video = document.getElementById('vid') as HTMLVideoElement;
      if (mode === 'camera') { stream = await openCamera(video); S.method = 'camera'; }
      else { video.src = URL.createObjectURL(file!); video.muted = true; await video.play(); video.onended = () => finishMeasure(); S.method = 'recorded video'; }
      stopSource = pump(video, onFrame);
    }
  } catch (e) {
    S.error = mode === 'camera' ? 'Could not open the camera. Allow camera access, or use tap-to-count.' : `Could not play this video (${e instanceof Error ? e.message : e}).`;
    render(); return;
  }
  liveTimer = window.setInterval(updateLive, 1000);
}

function updateLive() {
  if (!tracker || S.screen !== 'measure') return;
  const left = Math.max(0, SECS - Math.floor(S.elapsed));
  const timer = document.querySelector('.timer'); if (timer) timer.textContent = `${left}s`;
  const prog = document.getElementById('prog'); if (prog) prog.style.width = `${(Math.min(S.elapsed, SECS) / SECS) * 100}%`;
  const fin = document.querySelector<HTMLButtonElement>('[data-act="finish"]'); if (fin) fin.disabled = S.elapsed < 30;
  if (S.elapsed < 6) return;
  S.live = analyse(tracker);
  const num = document.getElementById('num'); if (num) num.firstChild!.textContent = S.elapsed > 10 ? String(Math.round(S.live.bpm)) : '–';
  const q = document.getElementById('qual'); if (q) q.innerHTML = qualityLine(S.live);
  drawWave(S.live, undefined, tracker.fps());
}

function stopAll() {
  stopSource?.(); stopSource = null;
  stream?.getTracks().forEach((t) => t.stop()); stream = null;
  clearInterval(liveTimer);
}

function finishMeasure() {
  if (S.screen !== 'measure') return;
  stopAll();
  if (!tracker || S.elapsed < 20) { S.error = 'Too short to count. Record at least 30 seconds.'; S.screen = 'mode'; render(); return; }
  S.analysis = analyse(tracker);
  S.result = classify({ ageMonths: S.ageMonths!, bpm: S.analysis.bpm, quality: S.analysis.quality, dangers: activeDangers() });
  S.screen = 'result'; render();
}

// ---------- events ----------
document.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'LABEL') return;
  const act = el.dataset.act;
  if (act === 'age') { S.ageMonths = Number(el.dataset.m); render(); }
  else if (act === 'go') { stopAll(); S.screen = el.dataset.s as Screen; if (S.screen === 'age') reset(); render(); window.scrollTo({ top: 0 }); }
  else if (act === 'danger') { S.dangers[el.dataset.d as DangerSign] = el.dataset.v === '1'; render(); }
  else if (act === 'none') { DANGERS.forEach((d) => (S.dangers[d] = false)); render(); }
  else if (act === 'refer') { S.analysis = null; S.tapBpm = null; S.method = 'danger signs'; S.result = classify({ ageMonths: S.ageMonths!, bpm: null, dangers: activeDangers() }); S.screen = 'result'; render(); }
  else if (act === 'mode') startMeasure(el.dataset.m as Mode);
  else if (act === 'tapmode') { taps = []; S.screen = 'tap'; render(); }
  else if (act === 'tap') {
    taps.push(performance.now());
    const b = document.getElementById('tapbtn'); if (b) b.textContent = `${taps.length} breath${taps.length === 1 ? '' : 's'}`;
    const d = document.querySelector<HTMLButtonElement>('[data-act="tapdone"]'); if (d) d.disabled = taps.length < 3;
    const secs = (performance.now() - taps[0]) / 1000; const p = document.getElementById('tprog'); if (p) p.style.width = `${Math.min(100, (secs / SECS) * 100)}%`;
    if (secs >= SECS) finishTap();
  }
  else if (act === 'tapdone') finishTap();
  else if (act === 'cancel') { stopAll(); S.screen = 'mode'; render(); }
  else if (act === 'finish') finishMeasure();
  else if (act === 'recount') { S.screen = 'mode'; render(); }
  else if (act === 'save') {
    const r = S.result!;
    S.visits.push({ at: new Date().toISOString(), ageMonths: S.ageMonths!, bpm: S.tapBpm ?? (S.analysis ? Math.round(S.analysis.bpm) : null), quality: S.analysis?.quality ?? 'manual', level: r.level, title: r.title, dangers: DANGERS.filter((d) => S.dangers[d]), method: S.method });
    store.save(S.visits); reset(); S.screen = 'history'; render();
  }
});

function finishTap() {
  const secs = taps.length > 1 ? (taps[taps.length - 1] - taps[0]) / 1000 : 0;
  // Rate from the intervals between taps (count − 1 intervals over the elapsed time), the same as a timed count.
  S.tapBpm = secs > 0 ? Math.round(((taps.length - 1) / secs) * 60) : null;
  S.analysis = null; S.method = 'tap count';
  S.result = classify({ ageMonths: S.ageMonths!, bpm: secs >= 15 ? S.tapBpm : null, quality: secs >= 45 ? 'good' : 'fair', dangers: activeDangers() });
  if (secs < 15) S.result.why.push('Tap for at least 15 seconds (ideally a full minute).');
  S.screen = 'result'; render();
}

/** Danger signs always flow into the result: a breathing count can never downgrade an urgent referral. */
const activeDangers = () => DANGERS.filter((d) => S.dangers[d]);

function reset() { S.ageMonths = null; S.dangers = {}; S.analysis = null; S.result = null; S.tapBpm = null; S.error = ''; tracker = null; }

document.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.act === 'months') { S.ageMonths = Number(el.value); const l = document.getElementById('mlabel'); if (l) l.textContent = `${el.value} mo`; }
});
document.addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement & HTMLSelectElement;
  if (el.dataset.act === 'pbpm') S.practiceBpm = Number(el.value);
  if (el.dataset.act === 'file' && el.files?.[0]) startMeasure('video', el.files[0]);
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
render();

