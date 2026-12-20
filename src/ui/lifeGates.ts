/**
 * Child-appropriate screens (B-PT-05): which parts of the You page a life stage may see. The stage comes from the
 * engine's stageForAge, never a second age calculation in a component.
 */
import { stageForAge } from '../engine/events';
import type { LifeStage } from '../engine/eventTypes';

export interface YouPageAccess {
  stage: LifeStage;
  /** Early childhood and childhood (under 13): no money boxes, no looks/smarts ratings. */
  child: boolean;
  /** Child or teenager (under 18): no vices, no "story sold", no wealth charts, no other lives. */
  minor: boolean;
  showMoney: boolean;
  showAttributes: boolean;
  showVices: boolean;
  showLegacy: boolean;
  showCharts: boolean;
  showPaths: boolean;
}

export function youPageAccess(age: number): YouPageAccess {
  const stage = stageForAge(age);
  const child = stage === 'early_childhood' || stage === 'childhood';
  const minor = child || stage === 'adolescence';
  return {
    stage,
    child,
    minor,
    showMoney: !child,
    showAttributes: !child,
    showVices: !minor,
    showLegacy: !minor,
    showCharts: !minor,
    showPaths: !minor,
  };
}
