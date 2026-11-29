// One place that turns a tracked video into a verdict, used by the app, the tests and the bench.
import { estimate, rhythmScore, type Estimate } from './dsp.ts';
import { movementShare, type MotionTracker } from './motion.ts';

export const MOVE_LIMIT = 0.03; // more than ~2 s of movement in a 60 s count → recount

export interface Analysis extends Estimate { moved: number }

export function analyse(tr: MotionTracker): Analysis {
  const fs = tr.fps();
  const e = estimate(tr.signal((x) => rhythmScore(x, fs)), fs);
  const moved = movementShare(tr.global, fs);
  if (moved > MOVE_LIMIT) {
    return { ...e, moved, quality: 'poor', reasons: [`The child or camera moved for about ${Math.round(moved * tr.global.length / fs)} s. Count again while the child is calm.`, ...e.reasons] };
  }
  return { ...e, moved };
}
