# 🌊 Tidal

**Count a child's breathing with any phone camera. No contact, no device, no internet.**

Pneumonia kills **over 700,000 children under 5 every year**, around 2,000 a day ([UNICEF](https://data.unicef.org/topic/child-health/pneumonia/)).
The frontline test health workers use is simple on paper: count the child's breaths for a full minute. **Fast breathing** is the key
sign of pneumonia in WHO's Integrated Management of Childhood Illness (IMCI) and integrated community case management (iCCM):

| Age | Fast breathing |
|---|---|
| under 2 months | ≥ 60 breaths/min |
| 2 to 11 months | ≥ 50 breaths/min |
| 12 months to 5 years | ≥ 40 breaths/min |

In practice, counting a small child's fast, irregular breathing by eye for 60 seconds is hard, which is why UNICEF's ARIDA programme
searched for automated respiratory-rate counters. The devices it trialled are dedicated hardware strapped to the child.

**Tidal turns any phone into a contactless breath counter.** Point the camera at the child's chest or tummy for one minute. Tidal tracks
the breathing motion in the video, counts every breath, checks the signal is trustworthy, and applies the WHO thresholds and danger
signs. Everything runs on the phone, offline, and the video never leaves it.

> Built for **GenHacks 2026**, Healthcare & Environmental track.
> ⚠️ A screening aid for trained health workers, not a diagnostic device. Always follow your local protocol.

**▶ Live:** https://tidal-psi.vercel.app · **🎬 Video:** on the Devpost submission

> ✅ **Submitted to GenHacks 2026 (Healthcare track)** on 30 Nov 2026.

## How a check works

1. **Age:** under 2 months / 2–11 months / 1–5 years, with an exact-month slider.
2. **Danger signs:** not able to drink, vomits everything, convulsions, lethargic, chest indrawing, stridor. **Any one → refer urgently**, whatever the breathing rate. Danger signs carry into every later result, so a recount can never downgrade a referral.
3. **Count for 60 s:**
   - 📷 **Camera:** frame the chest in the box. A live breathing wave, breath marks, timer and signal-quality line.
   - 👆 **Tap each breath:** a fallback or cross-check.
   - 🎞 **Analyse a recorded video.**
   - 🧪 **Practice mode:** a simulated chest at a chosen rate, to learn the tool.
4. **Result in WHO colours:**
   - 🩷 refer urgently
   - 🟡 fast breathing: treat per protocol, follow up in 3 days
   - 🟢 no fast breathing: home care
   - ⚪ **count again** when the signal was poor, the child moved, or a fair reading sits within 3 breaths of the threshold
5. **History:** saved on the phone, with follow-up dates.

## How the camera counts breaths

```
camera frame → 96×72 grayscale → brightness-normalised (lighting flicker)
  → 36 blocks over the chest: vertical optical flow (1-D Lucas–Kanade) against a keyframe
  → minus camera motion (median of margin blocks outside the chest box)
  → PCA fusion (most rhythmic component) → zero-phase band-pass 9–96 /min
  → two independent rates: spectral peak (FFT) and breath-by-breath count (zero crossings)
  → quality: spectral concentration + rhythm regularity + agreement + movement detector
  → WHO classification (src/imci.ts)
```

All signal processing is plain TypeScript (`src/dsp.ts`, `src/motion.ts`), no ML model and no download: it runs in real time on cheap phones.

## Validation (bench, synthetic video with known rates)

208 synthetic 60-second videos: rates 24–74/min including values either side of every WHO threshold, under 8 conditions (sensor noise, lighting flicker, hand-held shake, irregular breathing, shallow breathing, all combined, child movement).

| Engine: mean abs. error | Within ±2 /min | App: correct when shown | Asks to recount | **Dangerous misses** |
|---|---|---|---|---|
| **0.19 /min** | **98.9%** | **100%** | 15.6% (always when the child moves) | **0 / 240** |

The bench caught five real bugs, each fixed and covered by a test. One was a keyframe refresh that created a fake 20/min rhythm.
Full method, per-condition results and the honest scope (synthetic, **not clinical**) are in **[docs/VALIDATION.md](docs/VALIDATION.md)**.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (camera needs https or localhost)
npm test           # 16 tests: DSP, motion tracking, WHO rules, regressions
node --experimental-strip-types eval/bench.ts   # accuracy bench → eval/bench-results.json
npm run build
```

## What's next

- **Real-world validation:** adult self-tests against a chest-belt reference, then an expert video panel with children (the ARIDA protocol).
- **Languages** for community health workers (Hindi, Swahili, Amharic, Nepali) and voice prompts.
- **Chest-indrawing helper:** highlight lower-chest inward motion in the same video.
- **Export** of visit summaries to DHIS2 / community health records.

## Limitations

- **Calm child needed:** a crying or moving child forces a recount, which is by design.
- **Clothing:** very loose clothing can hide motion. A fitted top or bare tummy works best.
- **Phones:** low light and very cheap cameras add noise. The quality check asks for a recount rather than guessing.
- **Thresholds only:** this covers the fast-breathing criterion and a danger-sign checklist; other IMCI assessments are outside its scope.

MIT licence. Not a medical device.
