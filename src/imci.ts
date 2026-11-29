// WHO IMCI / iCCM fast-breathing classification for a child with cough or difficult breathing.
// Explicit, tested rules, so a health worker or supervisor can read exactly why a result was given.
// Sources: WHO IMCI chart booklet (2014 revision) and WHO/UNICEF integrated community case management (iCCM).
import type { Quality } from './dsp.ts';

export type DangerSign = 'unable-to-drink' | 'vomits-everything' | 'convulsions' | 'lethargic' | 'chest-indrawing' | 'stridor';
export const DANGER_LABEL: Record<DangerSign, string> = {
  'unable-to-drink': 'Not able to drink or breastfeed',
  'vomits-everything': 'Vomits everything',
  convulsions: 'Has had convulsions (fits)',
  lethargic: 'Unusually sleepy or unconscious',
  'chest-indrawing': 'Chest indrawing (lower chest pulls in when breathing in)',
  stridor: 'Stridor (harsh noise breathing in) when calm',
};

export function threshold(ageMonths: number): number {
  if (ageMonths < 2) return 60;
  if (ageMonths < 12) return 50;
  return 40;
}

export type Level = 'refer' | 'treat' | 'home' | 'recount';
export interface Classification { level: Level; title: string; actions: string[]; why: string[]; threshold: number }

export function classify(input: { ageMonths: number; bpm: number | null; quality?: Quality; dangers: DangerSign[] }): Classification {
  const { ageMonths, bpm, quality, dangers } = input;
  const thr = threshold(ageMonths);
  const why: string[] = [];
  if (ageMonths >= 60) why.push('These thresholds are for children under 5. Use your adult or older-child protocol.');

  if (dangers.length) {
    why.push(`Danger sign${dangers.length > 1 ? 's' : ''}: ${dangers.map((d) => DANGER_LABEL[d].toLowerCase()).join('; ')}.`);
    return { level: 'refer', threshold: thr, why, title: 'Refer urgently to a health facility',
      actions: ['Refer urgently: danger signs mean severe illness whatever the breathing rate.', 'Give the first dose of treatment before referral if your protocol says so.', 'Keep the child warm; continue breastfeeding if able.'] };
  }
  if (bpm == null || quality === 'poor') {
    why.push(bpm == null ? 'No breathing rate measured yet.' : 'The camera measurement was unreliable.');
    return { level: 'recount', threshold: thr, why, title: 'Measure again',
      actions: ['Count again while the child is calm (sleeping or feeding is best), or use tap-to-count for a full minute.'] };
  }
  const r = Math.round(bpm);
  const near = Math.abs(bpm - thr) <= 3;
  why.push(`${r} breaths/min measured; fast breathing for age ${ageLabel(ageMonths)} is ${thr} or more.`);
  if (near && quality !== 'good') {
    why.push('The rate is within 3 of the threshold and the signal was only fair.');
    return { level: 'recount', threshold: thr, why, title: 'Borderline: count again',
      actions: ['Count again for a full minute while the child is calm, then use the second count.'] };
  }
  if (bpm >= thr) {
    if (ageMonths < 2) {
      why.push('Fast breathing in a young infant (under 2 months) needs assessment at a health facility.');
      return { level: 'refer', threshold: thr, why, title: 'Fast breathing in a young infant: refer',
        actions: ['Refer to a health facility today.', 'Keep the baby warm and continue breastfeeding.'] };
    }
    return { level: 'treat', threshold: thr, why, title: 'Fast breathing: pneumonia',
      actions: ['Treat for pneumonia according to your local protocol (WHO recommends oral amoxicillin).', 'Follow up in 3 days, or sooner if the child gets worse.', 'Return immediately if the child cannot drink, becomes sleepy, or breathing gets harder.'] };
  }
  return { level: 'home', threshold: thr, why, title: 'No fast breathing',
    actions: ['No signs of pneumonia: cough or cold. Advise home care and fluids.', 'Return if breathing becomes fast or difficult, the child cannot drink, or gets worse.'] };
}

export function ageLabel(m: number): string {
  if (m < 2) return 'under 2 months';
  if (m < 12) return '2 to 11 months';
  return '1 to 5 years';
}
