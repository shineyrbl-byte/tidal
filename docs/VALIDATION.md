# Validation

## What this is, and what it is not

Tidal's breathing-rate engine was validated on **synthetic video with known ground truth** (`eval/bench.ts`).
That proves the signal processing works across rates and nuisances, and catches regressions. **It is not clinical validation.**
Real children, clothing, lighting and phones will be harder. The next step is the protocol UNICEF's ARIDA programme used:
compare against a panel of expert clinicians counting from video, in the target setting (see "Next steps").

## The bench

- **Videos:** 96×72 px synthetic videos at 30 fps, **60 s each** (the WHO counting window). A textured "chest" (like clothing folds) rises and falls at a known rate.
- **Rates:** 13 rates from **24 to 74 breaths/min**, including values just either side of the WHO thresholds (39, 42, 49, 52, 59, 62).
- **Conditions:** 8 conditions × 2 seeds = **208 runs**.

| Condition | What it simulates |
|---|---|
| clean | still camera, steady light |
| sensor noise | 4 grey levels of per-pixel noise (cheap camera, low light) |
| lighting flicker | slow drift plus mains-frequency aliasing |
| hand-held shake | random camera jitter |
| irregular breathing | strong breath-to-breath rate variability |
| small movement (shallow) | half the breathing amplitude, plus noise |
| all combined | noise + flicker + shake + irregular breathing |
| child moves (4 s) | the child wriggles for 4 seconds mid-count |

## Results (latest run: `eval/bench-results.json`)

**Engine** (the number before the WHO rules are applied), on the 176 runs it judged usable:

| Mean abs. error | Within ±2 /min | Within ±5 /min | Fast/not-fast agreement |
|---|---|---|---|
| **0.19 /min** | **98.9%** | **100%** | **99.8%** |

**The app's actual decision** (`src/imci.ts`: thresholds, plus "count again" when the signal is poor, the child moved, or a fair reading sits within 3 of the threshold):

| Correct when a result is shown | Asked to recount | Dangerous misses (fast breathing shown as "no fast breathing") |
|---|---|---|
| **100%** | 15.6% | **0 / 240** |

| Condition | MAE | Within ±2 | App correct | Recount share |
|---|---|---|---|---|
| clean | 0.03 | 100% | 100% | 0% |
| sensor noise | 0.08 | 100% | 100% | 0% |
| lighting flicker | 0.03 | 100% | 100% | 0% |
| hand-held shake | 0.05 | 100% | 100% | 0% |
| irregular breathing | 0.46 | 100% | 100% | 0% |
| small movement (shallow) | 0.40 | 90% | 100% | 25% |
| all combined | 0.36 | 100% | 100% | 0% |
| child moves (4 s) | n/a | n/a | n/a | **100%** (always asks to recount) |

## What the bench caught (test-driven fixes)

| Problem found | Cause | Fix |
|---|---|---|
| 48/min read as 13/min with sensor noise | Integrating frame-to-frame optical flow turned noise into a random walk | Displacement measured against a keyframe |
| 48/min read as **20/min** | A fixed 3 s keyframe refresh created a step every 3 s: a fake 20/min rhythm | Refresh every 7–9 s at jittered intervals (below the breathing band) |
| 28/min read as 56/min | "Most rhythmic component" picked one carrying a harmonic | First principal component by default; switch only if clearly more rhythmic |
| Child movement gave ~76/min with "good" quality | Fixed movement threshold hidden by sensor noise | Robust (median + 6·MAD) movement detector, episodes padded ±0.5 s, recount if >~2 s moved |
| Noise accepted as "fair" | Peak-to-median spectral ratio inflated by zero-padding | Spectral concentration (power near the peak) + rhythm regularity |

## Next steps to real-world validation

1. **Adult self-tests** with a reference (manual count of filmed breathing, or a chest-belt sensor) across phones and lighting.
2. **Expert video panel** (as in UNICEF ARIDA): clinicians count breaths from recorded videos of children; compare Tidal on the same videos (limits of agreement, sensitivity / specificity for fast breathing by age band).
3. **Usability study with community health workers**, comparing time-to-result and agreement with their standard ARI timer counts.
