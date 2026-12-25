/** The verdict, and the picture you are left with. */
import { shadeColor } from '../kit';
import { byCity } from '../../world/countries';
import { wonBy } from './logic';
import { INK, Pen, dab, ease } from './pen';
import { FACES, blend, drawBust, drawFigure, drawHand, cloth } from './people';
import { hasJury } from './skins';
import { bubble, deciderFace, drawCrown, sleeve, type Env } from './scene';
import { appealRoom, benchFront, boardTable, boxFront, crownRoom, panelTable, prisonRoom, skyline, table, tribunalRoom, woodOf } from './rooms';
import { deciderAt, judgeAt } from './layout';
import type { Verdict } from './sim';
import { PROPS } from './props';

const LAST: Readonly<Record<string, readonly [won: string, lost: string]>> = {
  jeweller: ['The jeweller has gone home to look for his necklace.', 'The necklace was worn again on Sunday.'], boathouse: ['The violin gave a concert in the spring.', 'The insurers paid in full. He bought a harp.'], safe: ['The dog slept through this as well.', 'The nephew has ordered a larger dog.'], carpark: ['The car had been very lovely. And very empty.', 'She drives a new one now. Same colour.'],
  lodger: ['Mrs Rudge would like her rent again, please.', 'He has taken a room in another town.'], snow: ['The snow had melted. The pictures hadn’t.', 'He went home. By car.'], will: ['Auntie is changing her will. Again.', 'She has sent her aunt some grapes.'],
  scaffold: ['The missing brace has been found. In a shed.', 'It was nobody’s fault. It usually is.'], knee: ['The hospital would like its scissors back.', 'The surgeon hummed all the way out.'], ledger: ['The lobster was entered in evidence.', 'He has gone away again. Somewhere warm.'],
  brick: ['He crossed the road, as he’d said he would.', 'The chair still wobbles. So does he.'], driver: ['He took the bus.', 'Another birthday, by post.'], savings: ['She walked past the bookmaker’s. Twice.', 'There are always the books.'],
  parade: ['Eleven years, and it was in a box.', 'The letter has gone back in its box.'], thumb: ['One thumb short of a case.', 'The expert has bought new glasses.'], confession: ['He read it himself this time. Slowly.', 'The sergeant keeps his medal.'],
};
const words = (e: Env, won: boolean): string => {
  const { config: c } = e.sim;
  if (e.sim.tally.settled) return 'Agreed.';
  if (c.mode === 'defence' || c.mode === 'prosecution') return (c.mode === 'defence') === won ? byCity(c.city, { london: 'Not guilty.', new_york: 'Not guilty.', berlin: 'Acquitted.' }) : 'Guilty.';
  if (c.mode === 'tribunal') return won ? 'We find for you.' : 'We find against you.';
  return c.skin.room === 'appeal' ? (won ? 'The conviction is quashed.' : 'The appeal is dismissed.') : won ? 'Released.' : 'Refused.';
};

/** The longest two seconds in the law. */
export function drawVerdict(p: Pen, e: Env, v: Verdict): void {
  const s = e.sim; const won = wonBy(s.tally); const span = s.durationMs - (s.turns[s.turns.length - 1]?.t0 ?? 0); const told = v.t > span * 0.45; const k = told ? ease((v.t - span * 0.45) / 220) : 0; const text = words(e, won); const good = won || s.tally.settled; const w = woodOf(e.room); const r = e.room; const crown = s.config.skin.room === 'crown';
  if (s.tally.settled) { plea(p, e, v, text, told); return; }
  if (crown) crownRoom(p, r); else if (s.config.mode === 'tribunal') tribunalRoom(p, r); else if (s.config.skin.room === 'appeal') appealRoom(p, r); else prisonRoom(p, r);
  const bust = (x: number, y: number, size: number, who: Parameters<typeof drawBust>[1], face: Parameters<typeof drawBust>[2], arms: NonNullable<Parameters<typeof drawBust>[3]>['arms']): void => drawBust(p.at(x, y, size), who, face, { t: e.t, ...(arms ? { arms } : {}) });
  if (crown && hasJury(s.config.city)) {
    const j = judgeAt(s); bust(j.x, j.y, j.r, e.cast.judge, FACES.neutral, 'clasped'); benchFront(p, r);
    // The foreman stands; the other eleven look at their shoes.
    for (let i = 0; i < 11; i++) { const at = { x: 830 + (i % 6) * 128 + (i > 5 ? 60 : 0), y: 440 + (i > 5 ? 104 : 0), r: 34 }; if (i % 6 === 0) continue; bust(at.x, at.y, at.r, e.cast.deciders[i + 1]!, told ? deciderFace(e, i + 1) : { ...FACES.neutral, gy: 0.9 }, 'clasped'); if (i === 5) boxFront(p, r, 790, 520, 830, 50, 7); }
    boxFront(p, r, 790, 640, 830, 140, 7); bust(900, 330, 62, e.cast.deciders[0]!, told ? { ...(good ? FACES.keen : FACES.stern), open: 0.5 * Math.abs(Math.sin(e.t * 12)) * (1 - k * 0.5) } : FACES.thinking, 'notes'); boxFront(p, r, 790, 566, 222, 60, 2);
    const c = e.cast.parts.c; const theirs = s.config.mode === 'prosecution'; const f = !told ? FACES.afraid : won !== theirs ? blend(FACES.shock, FACES.happy, k) : blend(FACES.shock, FACES.sad, k); bust(330, 400 - (told && won !== theirs ? Math.abs(Math.sin(e.t * 9)) * 16 : 0), 76, c, f, told ? (won !== theirs ? 'raised' : 'gasp') : 'collar'); bust(560, 372, 56, e.cast.officer, FACES.neutral, 'folded'); boxFront(p, r, 170, 596, 490, 190, 4); table(p, r, 770);
    bubble(p, told ? text : '...', 1180, 250, [962, 344], { size: told ? 52 : 40, max: 420, pop: told ? v.t - span * 0.45 : 999, fill: told ? (good ? '#fff0c2' : '#e9dfe2') : '#fffdf5' });
    return;
  }
  const mid = Math.floor(e.cast.deciders.length / 2); const berlin = crown;
  e.cast.deciders.forEach((who, i) => { const at = berlin ? { ...deciderAt(s, i), y: deciderAt(s, i).y } : s.config.mode === 'tribunal' ? deciderAt(s, i) : deciderAt(s, i); bust(at.x, at.y - (i === mid && told ? 12 : 0), at.r * (i === mid ? 1.12 : 1), who, i === mid ? { ...(good ? FACES.keen : FACES.stern), open: told ? 0.4 * Math.abs(Math.sin(e.t * 12)) : 0 } : deciderFace(e, i), i === mid ? 'notes' : 'clasped'); });
  if (berlin) benchFront(p, r); else if (s.config.mode === 'tribunal') panelTable(p, r); else boardTable(p, r, s.config.skin.room === 'appeal');
  const theirs = s.config.mode === 'prosecution'; const up = won !== theirs; const c = e.cast.parts.c; table(p, r, 790, crown || s.config.skin.room === 'appeal' ? undefined : '#8f7a5a');
  if (s.config.self) { sleeve(p, e, 730, 850, 470, told ? (up ? 'flat' : 'fist') : 'fist'); sleeve(p, e, 870, 850, 1130, told ? (up ? 'flat' : 'fist') : 'fist'); }
  else { bust(330, 560 - (told && up ? Math.abs(Math.sin(e.t * 9)) * 18 : 0), 78, c, !told ? FACES.afraid : up ? blend(FACES.shock, FACES.happy, k) : blend(FACES.shock, FACES.sad, k), told ? (up ? 'raised' : 'gasp') : 'collar'); p.rect(r.x0, 800, 640 - r.x0, r.y1 - 800, crown || s.config.skin.room === 'appeal' ? w.wood : '#8f7a5a'); }
  stamp(p, e, told, k, good); const at = deciderAt(s, mid); bubble(p, told ? text : '...', 1010, 520, [at.x + 20, at.y + at.r + 8], { size: told ? 46 : 40, max: 460, pop: told ? v.t - span * 0.45 : 999, fill: told ? (good ? '#fff0c2' : '#e9dfe2') : '#fffdf5' });
}
/** An answer you can hear. */
function stamp(p: Pen, e: Env, told: boolean, k: number, good: boolean): void {
  if (e.sim.config.skin.room === 'crown') return; const x = 1330; const y = 700; p.turned(x, y, 0.05, (q) => { q.rect(-110, -74, 220, 148, '#f6efdc', 3, INK, 5); for (let i = 0; i < 5; i++) q.line([[-88, -48 + i * 20], [40 - (i % 3) * 22, -48 + i * 20]], '#8b8372', 4); if (told) q.turned(38, 22, -0.2, (z) => { const c = good ? '#3f8a4c' : '#b3342a'; z.ell(0, 0, 44, 44, undefined, c, 7); if (good) z.line([[-20, 0], [-5, 17], [22, -17]], c, 9); else z.line([[-17, -17], [17, 17]], c, 9).line([[17, -17], [-17, 17]], c, 9); }); });
  const lift = told ? 30 + k * 60 : 120 + Math.sin(e.t * 5) * 6; p.rect(x + 20, y - lift, 60, 26, '#4a3423', 3, INK, 4).rect(x + 36, y - lift - 56, 28, 58, '#7e5230', 8, INK, 4); drawHand(p.at(x + 52, y - lift - 58, 90), 0, 0, e.cast.judge.skin, 0.3);
}
function plea(p: Pen, e: Env, v: Verdict, text: string, told: boolean): void {
  drawCrown(p, e); p.fade(0.55, () => p.rect(e.room.x0, e.room.y0, e.room.x1 - e.room.x0, e.room.y1 - e.room.y0, '#2a1f18')); const k = ease(v.t / 320); const j = told ? 0 : Math.sin(v.t / 70) * 10 * k;
  const theirs = e.cast.counsel; const you = e.cast.you; const y = 500 + j; const gap = (1 - k) * 400;
  const arm = (hand: number, from: number, c: string): void => { const out = from > hand ? 1 : -1; const wrist = hand + out * 96; for (const [w, col] of [[126, INK], [112, c]] as const) p.line([[wrist + out * 40, y + 8], [from, y + 100]], col, w); p.rect(wrist - 26, y - 56, 52, 120, '#fbfaf4', 8, INK, 6); };
  arm(800 + gap, e.room.x1 + 60, cloth(theirs)); arm(800 - gap, e.room.x0 - 60, cloth(you));
  // Theirs behind, yours in front, and four of their fingers coming round.
  p.rect(740 + gap, y - 44, 146, 92, theirs.skin, 34, INK, 6); p.rect(714 - gap, y - 38, 138, 84, you.skin, 32, INK, 6); p.turned(812 - gap, y - 42, 0.35, (q) => q.rect(-46, -17, 84, 34, you.skin, 17, INK, 5)); if (k > 0.96) for (let i = 0; i < 4; i++) p.rect(716, y - 28 + i * 18, 50 - i * 3, 19, theirs.skin, 9, INK, 4);
  if (told) bubble(p, text, 800, 260, [800, 420], { size: 46, pop: v.t });
}

// ---------------------------------------------------------------------------------------------------------------------

export function drawEnding(p: Pen, e: Env, ms: number): void {
  const s = e.sim; const won = wonBy(s.tally); const r = e.room; const mode = s.config.mode; const k = ease(ms / 420); const W = r.x1 - r.x0;
  const free = mode === 'prosecution' ? !won : won;
  if (s.tally.settled) corridor(p, e); else if (mode === 'tribunal') { if (won) steps(p, e, true); else corridor(p, e); }
  else if (s.config.skin.room === 'prison') { if (won) gate(p, e, ms); else cell(p, e); }
  else if (free) steps(p, e, mode !== 'prosecution'); else stairs(p, e, ms);
  // One line, and the lights going down.
  p.fade(0.5 * k, () => { p.rect(r.x0, r.y0, W, 40, '#120c08').rect(r.x0, r.y1 - 150, W, 150, '#120c08'); }); const pair = LAST[s.theCase.id]!; p.fade(k, () => { p.text(s.tally.settled ? 'Neither side is happy. That is how you can tell.' : pair[won ? 0 : 1], 800, r.y1 - 82, 40, '#fff3d6', { max: 1500 }); });
}
/** Out into the weather. */
function steps(p: Pen, e: Env, ours: boolean): void {
  const r = e.room; const s = e.sim; skyline(p, r, r.x0, r.y0, r.x1 - r.x0, 560 - r.y0); p.rect(r.x0, 556, r.x1 - r.x0, r.y1 - 556, '#8b8d8c', 0, INK, 5); const stone = byCity(r.city, { london: '#d9d2bf', new_york: '#e4dfd2', berlin: '#cfc3a4' });
  p.rect(360, r.y0, 880, 580 - r.y0, stone, 0, INK, 6).poly([[320, 60], [800, r.y0 - 60], [1280, 60]], shadeColor(stone, 0.95), INK, 6); for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) p.rect(400 + i * 146, 80, 66, 480, shadeColor(stone, 1.06), 4, INK, 5).rect(390 + i * 146, 66, 86, 22, stone, 2, INK, 4);
  p.rect(676, 150, 248, 410, '#4b3524', 0, INK, 6).rect(690, 164, 106, 396, '#f7dc8c', 0, INK, 4).rect(804, 164, 106, 396, '#6d4a2c', 0, INK, 4); for (let i = 0; i < 7; i++) p.rect(300 - i * 60, 556 + i * 40, 1000 + i * 120, 42, shadeColor(stone, 0.98 - i * 0.035), 0, INK, 4);
  const fig = (x: number, y: number, h: number, w: Parameters<typeof drawFigure>[1], f: keyof typeof FACES, o: Parameters<typeof drawFigure>[3]): void => { p.ell(x, y, h * 0.2, h * 0.035, 'rgba(0,0,0,0.25)'); drawFigure(p.at(x, y - (o?.arms === 'up' ? Math.abs(Math.sin(e.t * 8)) * 16 : 0), h), w, FACES[f], { t: e.t, ...o }); };
  const c = { ...e.cast.parts.c, ...(e.cast.parts.c.dress === 'prison' ? { dress: 'suit' as const } : {}) }; if (ours) { fig(560, 720, 330, e.cast.you, 'happy', { arms: 'clasped' }); fig(800, 760, 400, c, 'happy', { arms: 'up' }); fig(1050, 720, 340, e.cast.gallery[0]!, 'happy', { arms: 'raised' }); fig(1190, 700, 310, e.cast.gallery[1]!, 'keen', { arms: 'clasped' }); }
  else { fig(780, 770, 420, c, 'smug', { arms: 'raised' }); fig(430, 720, 320, e.cast.you, 'cross', { arms: 'folded' }); if (s.config.mode === 'prosecution') fig(1130, 720, 320, e.cast.counsel, 'happy', { arms: 'lapels' }); }
  for (let i = 0; i < 7; i++) { const x = r.x0 + ((dab(i, 4) * 1700 + e.t * (90 + i * 16)) % (r.x1 - r.x0)); const y = 120 + dab(i, 5) * 180 - e.t * 9; const f = Math.sin(e.t * 14 + i) * 13; p.line([[x - 18, y - f], [x, y], [x + 18, y - f]], '#5d6468', 5); }
}
/** Down, one at a time, holding the rail. */
function stairs(p: Pen, e: Env, ms: number): void {
  const r = e.room; const w = woodOf(r); p.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, '#5a5f58'); for (let row = 0; row < 14; row++) for (let i = 0; i < 24; i++) if (dab(row * 31 + i, 6) < 0.4) p.rect(r.x0 + i * 82 + (row % 2) * 40, r.y0 + row * 78, 72, 60, undefined, 0, '#4c514b', 4);
  p.poly([[r.x0, r.y0], [520, r.y0], [300, 330], [r.x0, 360]], '#f3dfa4').rect(r.x0, 300, 340 - r.x0, 24, w.wood, 0, INK, 5); p.fade(0.2, () => p.poly([[r.x0, r.y0], [560, r.y0], [1350, r.y1], [500, r.y1]], '#fff0bf'));
  for (let i = 0; i < 9; i++) p.rect(330 + i * 128, 330 + i * 62, 1500, 700, shadeColor('#8b867a', 1 - i * 0.06), 0, INK, 5); p.line([[260, 160], [1420, 740]], INK, 20).line([[260, 160], [1420, 740]], '#aab4bb', 12);
  const k = ms / 1500; const x = 620 + k * 90; const y = 498 + k * 44; const c = e.cast.parts.c; drawFigure(p.at(x + 150, y + 74, 380), c, FACES.ashamed, { t: e.t, arms: 'clasped', walk: e.t * 5 }); drawFigure(p.at(x - 120, y - 52, 390), { ...e.cast.officer, hat: 'peaked' }, FACES.neutral, { t: e.t, walk: e.t * 5 + 1 });
}
/** A gate from the good side. */
function gate(p: Pen, e: Env, ms: number): void {
  const r = e.room; skyline(p, r, r.x0, r.y0, r.x1 - r.x0, 700 - r.y0); PROPS.sun(p.at(1240, 150, 240)); p.rect(r.x0, 140, 860 - r.x0, 560, '#8f8778', 0, INK, 6); for (let row = 0; row < 9; row++) for (let i = 0; i < 10; i++) if (dab(row * 13 + i, 3) < 0.5 && r.x0 + i * 92 + (row % 2) * 46 < 770) p.rect(r.x0 + i * 92 + (row % 2) * 46, 158 + row * 60, 80, 46, undefined, 0, '#7c7466', 4);
  p.path([r.x0, 128], [[r.x0 + 100, 96, r.x0 + 200, 128], [r.x0 + 300, 160, r.x0 + 400, 128], [700, 96, 860, 128]], undefined, '#4d5358', 6); p.rect(500, 230, 270, 470, '#1d2124', 0, INK, 7).poly([[770, 230], [910, 170], [910, 760], [770, 700]], '#4d5a5e', INK, 7); for (let i = 0; i < 6; i++) p.ell(870, 230 + i * 90, 6, 6, '#c9ccc8'); p.rect(r.x0, 696, r.x1 - r.x0, r.y1 - 696, '#a7a08e', 0, INK, 6).rect(r.x0, 800, r.x1 - r.x0, r.y1 - 800, '#6d6f73', 0, INK, 5);
  const c = { ...e.cast.parts.c, dress: 'coat' as const }; const x = 960 + (ms / 1500) * 70; p.ell(x, 782, 80, 13, 'rgba(0,0,0,0.25)'); drawFigure(p.at(x, 780, 420), c, FACES.happy, { t: e.t, arms: 'rail', walk: e.t * 4 }); p.rect(x + 74, 560, 96, 70, '#c79a63', 3, INK, 5).line([[x + 74, 594], [x + 170, 594]], '#efe6cf', 5).line([[x + 122, 560], [x + 122, 630]], '#efe6cf', 5);
  drawFigure(p.at(1330, 772, 360), e.cast.gallery[2]!, FACES.happy, { t: e.t, arms: 'raised' }); drawFigure(p.at(600, 696, 330), { ...e.cast.officer, hat: 'peaked' }, FACES.neutral, { t: e.t, arms: 'folded' });
}
/** The same four walls. */
function cell(p: Pen, e: Env): void {
  const r = e.room; p.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, '#7d8a84').rect(r.x0, 400, r.x1 - r.x0, r.y1 - 400, '#64756d').rect(r.x0, 394, r.x1 - r.x0, 12, '#4a5751').rect(r.x0, 720, r.x1 - r.x0, r.y1 - 720, '#5a564d', 0, INK, 6);
  p.rect(940, 80, 300, 190, '#4d5358', 3, INK, 6); skyline(p, { ...r }, 954, 94, 272, 162); for (let i = 0; i < 6; i++) p.rect(984 + i * 44, 88, 13, 176, '#33393c', 0, INK, 3); p.fade(0.22, () => p.poly([[954, 256], [1226, 256], [900, 860], [420, 860]], '#fff2c4'));
  p.rect(250, 560, 640, 38, '#e4ddc8', 6, INK, 6).rect(250, 598, 640, 26, '#4d5358', 0, INK, 5).rect(262, 624, 18, 120, '#33393c').rect(858, 624, 18, 120, '#33393c').rect(270, 520, 130, 48, '#f6f1e2', 12, INK, 5); for (let i = 0; i < 11; i++) p.line([[1330 + (i % 5) * 22, 330 + Math.floor(i / 5) * 60], [1328 + (i % 5) * 22, 370 + Math.floor(i / 5) * 60]], '#e9e4d6', 5);
  drawFigure(p.at(620, 740, 470), { ...e.cast.parts.c, dress: 'prison' }, FACES.sad, { t: e.t, sit: true, arms: 'chin' }); p.rect(1010, 640, 190, 18, '#9a6a3c', 2, INK, 5).rect(1030, 658, 12, 90, '#9a6a3c', 0, INK, 4).rect(1168, 658, 12, 90, '#9a6a3c', 0, INK, 4); PROPS.cup(p.at(1110, 606, 80), {});
}
/** Afterwards, by the vending machine or where one will be. */
function corridor(p: Pen, e: Env): void {
  const r = e.room; const w = woodOf(r); const late = r.year >= 1970; p.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, late ? '#cfc6ad' : '#a99b7e').rect(r.x0, 380, r.x1 - r.x0, 330, late ? '#b7a98a' : w.wood, 0, INK, 5).rect(r.x0, 706, r.x1 - r.x0, r.y1 - 706, '#8d8270', 0, INK, 6); for (let i = 0; i < 12; i++) p.poly([[r.x0 + i * 170, 706], [r.x0 + i * 170 + 85, 706], [r.x0 + i * 200 + 40, r.y1], [r.x0 + i * 200 - 70, r.y1]], '#9c917d');
  for (const x of [250, 700]) { p.rect(x, 130, 210, 580, w.dark, 4, INK, 6).rect(x + 20, 156, 170, 200, shadeColor(w.dark, 1.25), 3, INK, 4).rect(x + 20, 390, 170, 280, shadeColor(w.dark, 1.25), 3, INK, 4).ell(x + 188, 420, 10, 10, w.gold, INK, 3); }
  if (late) { p.rect(1130, 190, 230, 520, '#a8483a', 10, INK, 6).rect(1152, 214, 130, 330, '#26302f', 4, INK, 4); for (let i = 0; i < 12; i++) p.rect(1162 + (i % 3) * 40, 230 + Math.floor(i / 3) * 78, 28, 46, ['#e6b83a', '#5d8aa8', '#6fa35a', '#efe6cf'][i % 4], 3, INK, 3); p.rect(1300, 290, 40, 60, '#efe6cf', 2, INK, 3); } else { p.rect(1130, 560, 260, 24, w.light, 3, INK, 5).rect(1150, 584, 20, 126, w.dark, 0, INK, 4).rect(1350, 584, 20, 126, w.dark, 0, INK, 4); PROPS.flowers(p.at(1260, 480, 160), {}); }
  const you = e.cast.you; drawFigure(p.at(560, 800, 440), e.cast.parts.c, e.sim.tally.settled ? FACES.neutral : FACES.sad, { t: e.t, arms: e.sim.tally.settled ? 'clasped' : 'chin' }); drawFigure(p.at(800, 810, 450), you, e.sim.tally.settled ? FACES.thinking : FACES.ashamed, { t: e.t, arms: 'folded' }); const g = e.cast.witness.b; drawFigure(p.at(1040 + (e.t * 30) % 160, 760, 370), e.sim.tally.settled ? e.cast.counsel : g, FACES.happy, { t: e.t, walk: e.t * 6 });
}
