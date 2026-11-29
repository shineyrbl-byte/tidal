# Devpost submission: GenHacks 2026, track **Healthcare & Environmental**

> ✅ **SUBMITTED on Devpost, 30 Nov 2026** (Healthcare track).
>
> Deadline: **26 Dec 2026, 5:00 PM ET** (27 Dec, 3:30 AM IST). Add every team member on Devpost. Video must have **embedding on** (YouTube default).

**Project name:** Tidal

**Tagline:** Count a child's breathing with any phone camera: a contactless, offline breath counter for pneumonia screening, built on WHO fast-breathing thresholds.

**Links**
- Try it: https://tidal-psi.vercel.app (practice mode works anywhere; the camera needs a phone or webcam)
- Code: https://github.com/shineyrbl-byte/tidal
- Video: _paste YouTube link_ (2:14)

**Track:** Healthcare & Environmental

**Built with:** typescript, vite, web-apis (getUserMedia, requestVideoFrameCallback), canvas, service-workers, pwa, signal-processing, optical-flow, vercel

**Image gallery (from ~/Downloads, in order):** tidal-1-cover, 2-problem, 3-danger, 4-measure, 5-result, 6-refer, 7-tap, 8-history, 9-how-it-works, 10-validation
**Thumbnail:** ~/Downloads/tidal-thumbnail.png

---

## About the project (paste into "Story")

## Inspiration
Pneumonia kills over 700,000 children under five every year, around 2,000 a day.
- **The test:** the World Health Organization's frontline test is low-tech: count the child's breaths for one full minute. Fast breathing (50+ a minute for babies aged 2 to 11 months, 40+ for children aged 1 to 5) is the key sign.
- **Why it goes wrong:** a small child breathes fast and irregularly, wriggles and cries, so counting by eye is hard to get right.
- **What exists:** UNICEF's ARIDA programme went looking for automated respiratory-rate counters, and the devices it trialled are dedicated hardware strapped to the child.

Almost every community health worker already carries a phone with a camera. We wanted that phone to be the counter.

## What it does
**Tidal turns a phone camera into a contactless breath counter, wrapped in the WHO decision rules.**

1. **Age:** under 2 months, 2–11 months, or 1–5 years. The fast-breathing threshold depends on it.
2. **Danger signs first:** unable to drink, vomits everything, convulsions, lethargy, chest indrawing, stridor. **Any one → refer urgently**, whatever the breathing rate. Danger signs carry into every later result, so counting again can never downgrade a referral.
3. **Count for 60 seconds:**
   - 📷 **Camera:** frame the chest or tummy in the box. Tidal shows a live breathing wave with a mark on every breath, a timer, and a signal-quality line.
   - 👆 **Tap each breath** as a fallback or cross-check.
   - 🎞 **Analyse a recorded video.**
   - 🧪 **Practice mode:** a simulated chest at a chosen rate, for training.
4. **Result in WHO colours:**
   - 🩷 **Refer urgently.**
   - 🟡 **Fast breathing:** treat per local protocol, follow up in 3 days.
   - 🟢 **No fast breathing:** home care.
   - ⚪ **Count again:** when the signal is poor, the child moved, or a fair reading sits within 3 breaths of the threshold.

   Every result shows its reasons.
5. **History:** saved on the phone, with follow-up dates.

The video never leaves the phone, and the app works offline after the first visit.

## How we built it
**No AI model, no server.** The pipeline is plain TypeScript signal processing that runs in real time on cheap phones:
1. **Frames:** each camera frame is reduced to 96×72 grayscale and **brightness-normalised**, so lighting flicker doesn't look like motion.
2. **Motion:** 36 blocks over the chest each estimate vertical motion with **1-D Lucas–Kanade optical flow against a keyframe**.
3. **Stabilise:** **camera shake** is measured in blocks outside the chest box and subtracted.
4. **Fuse:** **PCA** fuses the blocks, and the most rhythmic component wins.
5. **Filter:** a zero-phase band-pass from 9 to 96 breaths a minute.
6. **Count twice, independently:** a spectral peak (FFT) and a breath-by-breath zero-crossing count. They must agree.
7. **Quality:** spectral concentration, rhythm regularity, and a robust movement detector (median + 6·MAD).
8. **Decide:** `src/imci.ts` applies the WHO IMCI/iCCM thresholds and danger signs as explicit, tested rules.

The app itself is Vite + TypeScript, with `getUserMedia` / `requestVideoFrameCallback` for the camera, canvas for the live waveform, a service worker for offline use, and Vercel for hosting.

## Testing and validation
We built a bench: **208 synthetic one-minute videos** with known rates (24–74 a minute, including values just either side of each WHO threshold), under sensor noise, lighting flicker, hand-held shake, irregular breathing, shallow breathing, all of these combined, and a wriggling child.

- **Engine:** mean error **0.19 breaths a minute**, 98.9% within ±2.
- **App decision:** **100% correct when a result is shown**, **0 of 240 dangerous misses** (fast breathing shown as normal). It asks to count again 15.6% of the time, including every run where the child moved.
- **16 unit tests** cover the DSP, motion tracking, the WHO rules and every regression below.

We're clear about the scope: this is a synthetic bench, **not clinical validation**. The next step is the ARIDA protocol, comparing Tidal against an expert panel counting from video of real children.

## Challenges we ran into
The bench caught five real bugs:
1. **Sensor noise:** 48 breaths a minute read as **13**, because integrating frame-to-frame motion turned camera noise into a random walk. We switched to a keyframe.
2. **A fake rhythm:** 48 a minute read as **20**, because refreshing the keyframe every 3 seconds created a fake rhythm of exactly 20 a minute. Now refreshes are jittered, every 7–9 s, below the breathing band.
3. **A harmonic:** 28 a minute read as **56**, because the component picker grabbed a harmonic. Now it uses the first principal component unless another is clearly more rhythmic.
4. **Missed movement:** a wriggling child gave ~76 a minute with "good" quality. A robust movement detector now forces a recount.
5. **Noise accepted as signal:** pure noise was rated "fair" by a peak-to-median measure. Spectral concentration fixed it.

Browser testing found one more, a **safety bug**: after a danger-sign referral, tapping "Count again" dropped the danger signs. They now always carry through.

## Accomplishments that we're proud of
- **0 dangerous misses** on the bench, and a design that says "count again" instead of guessing.
- A **contactless** counter on any phone: no hardware to buy, strap on or keep charged.
- Every step is explicit and testable, from the optical flow to the WHO rule.

## What we learned
- In health tools, *knowing when not to answer* matters as much as accuracy.
- Simulated video with known ground truth is a powerful way to find bugs before anyone touches a patient. You also have to be honest that it isn't clinical evidence.
- Small signal-processing choices (integration, refresh timing, component choice) can change the answer completely.

## What's next for Tidal
- Real-world validation: adult self-tests against a chest-belt reference, then an expert video panel with children.
- Languages and voice prompts for community health workers (Hindi, Swahili, Amharic, Nepali).
- A chest-indrawing helper that highlights lower-chest inward motion in the same video.
- Export of visit summaries to DHIS2 and other community health records.

**Disclaimer:** Tidal is a screening aid for trained health workers, based on WHO IMCI/iCCM. It is not a diagnostic device.

---

## Demo video (2:14): scenes
| Time | Scene |
|---|---|
| 0:00 | Title |
| 0:07 | Problem: 700,000+ deaths a year, WHO thresholds, counting by eye is hard |
| 0:24 | Age → danger-sign checklist |
| 0:36 | Four ways to count |
| 0:44 | Camera count in practice mode (simulated chest, 54/min): live wave, breath marks, quality |
| 0:58 | WHO result: 55/min → fast breathing for 2–11 months; actions and reasons |
| 1:12 | Chest indrawing → refer urgently; a recount can't downgrade it |
| 1:20 | Tap to count: 35/min → no fast breathing for a toddler |
| 1:27 | History with a follow-up date |
| 1:32 | How the camera counts breaths |
| 1:47 | Validation: 0.2/min error, 0/240 dangerous misses; synthetic, not clinical |
| 2:09 | Outro |

## YouTube
**Title (≤100):** Tidal: count a child's breathing with any phone camera | GenHacks 2026

**Description:**
```
Tidal turns any phone camera into a contactless breath counter for pneumonia screening, wrapped in the WHO fast-breathing rules.

- Age and danger-sign checklist (any danger sign: refer urgently)
- Count breaths for 60 s with the camera, by tapping, from a video, or in practice mode
- Live breathing wave, a mark on every breath, signal quality
- WHO result: refer / treat and follow up / home care, or "count again" when the reading can't be trusted
- No AI model, no server: signal processing on the phone, works offline, video never leaves the device

Bench validation on 208 synthetic one-minute videos: 0.2 breaths/min average error, 0 of 240 dangerous misses. Synthetic, not clinical: real-world validation is next.

Screening aid for trained health workers, not a diagnostic device. The demo uses practice mode (a simulated chest).

Try it: https://tidal-psi.vercel.app
Code: https://github.com/shineyrbl-byte/tidal

0:00 Intro
0:07 The problem
0:24 Age and danger signs
0:36 Ways to count
0:44 Camera count
0:58 WHO result
1:12 Danger signs: refer
1:20 Tap to count
1:27 History
1:32 How it works
1:47 Validation

GenHacks 2026, Healthcare & Environmental track.
```
