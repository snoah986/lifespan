/** What the shell needs to put a job on the screen, and how the sneaking ones do it. */
import { drawLock } from './closeups';
import type { EndKind, EndPicture } from './ending';
import type { JobConfig, Report } from './logic';
import type { Ctx } from './pen';
import type { GoodKind, WatcherKind } from './plan';
import { Stage, type Said, type View } from './scene';
import { lockAt, type SneakPlay } from './sims';
import { you } from './sneak';

export interface DrawOptions { readonly view: View; readonly said: Said | null; readonly calm: boolean; readonly poke: number; readonly year: number }
export interface Show {
  readonly width: number; readonly hubbub: number; readonly caps: readonly (readonly [string, string])[]; readonly waking: string;
  /** The middle of the picture, across. */
  centre(): number;
  /** 0 calm to 1 somebody is right behind you. */
  strain(): number;
  kindOf(who: number | undefined): WatcherKind | undefined;
  draw(ctx: Ctx, t: number, o: DrawOptions, over: () => void): void;
  picture(year: number, r: Report): EndPicture;
}
export const endKind = (r: Report, chased: boolean): EndKind => (r.caught ? 'caught' : r.haul < 0.25 ? 'thin' : chased ? 'chased' : 'away');

export class SneakShow implements Show {
  readonly width = 1600; readonly hubbub: number; readonly caps: readonly (readonly [string, string])[]; readonly waking: string; private stage: Stage | null = null;
  constructor(private readonly play: SneakPlay, private readonly job: JobConfig, private readonly city: string) {
    this.hubbub = job.mode === 'lift' ? 0.2 : 0; this.caps = [['Arrows', 'move'], ['Enter', 'take, hide'], ['X', job.mode === 'lift' ? 'stroll' : 'creep'], job.mode === 'crew' ? ['[', 'swap'] : [']', 'whistle']];
    this.waking = job.mode === 'lift' ? 'They’re onto you!' : job.mode === 'wall' ? 'Bed check!' : job.mode === 'crew' ? 'Everybody’s up!' : job.venue.id === 'house' || job.venue.id === 'flat' ? 'The house is awake!' : 'They’re all looking!';
  }
  centre(): number { return 800; }
  strain(): number { return this.play.s.watchers.reduce((a, w) => Math.max(a, w.mode === 'chase' ? 1 : w.mode === 'asleep' ? w.wake * 0.6 : w.meter * 0.8), 0); }
  kindOf(who: number | undefined): WatcherKind | undefined { return who === undefined ? undefined : this.play.s.watchers[who]?.def.kind; }
  draw(ctx: Ctx, t: number, o: DrawOptions, over: () => void): void {
    const s = this.play.s; this.stage ??= new Stage(s.plan, { year: o.year, city: this.city, lit: s.plan.lit }, this.job.mode);
    this.stage.draw(ctx, s, t, o, over); if (s.lock) { const p = lockAt(s); drawLock(ctx, s.lock, p.x, p.y, t, s.lock.on.kind, o.calm); }
    this.stage.portrait(ctx, s, t, o.view);
  }
  picture(year: number, r: Report): EndPicture {
    const s = this.play.s; const hot = s.watchers.find((w) => w.mode === 'chase'); const goods: readonly GoodKind[] = s.tally.goods;
    return { kind: endKind(r, !!hot), venue: this.job.venue.id, year, city: this.city, goods, trophy: s.tally.trophy, lost: you(s).lost, witness: hot?.def.kind ?? 'guard', seed: 7 + s.tally.items };
  }
}
