/** Photographs, things in evidence bags, and what people see when they shut their eyes. */
import type { Backdrop, Exhibit, Picture } from './caseTypes';
import { INK, Pen, dab } from './pen';
import { PROPS, type Looks, type PropId } from './props';

function backdrop(p: Pen, bg: Backdrop): void {
  const all = (c: string): void => { p.rect(-0.5, -0.5, 1, 1, c); };
  const ground = (y: number, c: string): void => { p.rect(-0.5, y, 1, 0.5 - y, c); };
  switch (bg) {
    case 'day': all('#bfdce6'); p.ell(-0.24, -0.34, 0.12, 0.045, '#fff').ell(-0.16, -0.36, 0.1, 0.05, '#fff').ell(0.3, -0.28, 0.1, 0.035, '#fff'); ground(0.28, '#a8b98a'); break;
    case 'night': all('#33405c'); for (let i = 0; i < 9; i++) p.ell(-0.46 + dab(i, 1) * 0.92, -0.48 + dab(i, 2) * 0.4, 0.007, 0.007, '#f5edc8'); ground(0.3, '#5b5f6b'); break;
    case 'dusk': all('#8a93a8'); p.rect(-0.5, -0.05, 1, 0.35, '#b3a6a6'); ground(0.3, '#7d7f86'); break;
    case 'wet': all('#46566a'); ground(0.28, '#59697a'); break;
    case 'snow': all('#a9b7c4'); ground(0.24, '#eef3f6'); break;
    case 'room': all('#d9c9a3'); for (let i = 0; i < 7; i++) p.rect(-0.5 + i * 0.15, -0.5, 0.05, 0.8, '#cfbd93'); ground(0.3, '#a4774c'); break;
    case 'dim': all('#7b6a5a'); ground(0.3, '#5c4735'); break;
    case 'cell': all('#c3c8ba'); p.rect(-0.5, 0, 1, 0.32, '#8fa39a').rect(-0.5, -0.015, 1, 0.02, '#5f7068'); ground(0.32, '#8b867a'); break;
    case 'paper': all('#e6d9b8'); break;
    default: break;
  }
}

export interface PictureOptions { readonly wet?: number; readonly old?: boolean }
/** Draws in a square one unit wide, centred on the pen. */
export function drawPicture(p: Pen, pic: Picture, w: Looks, o: PictureOptions = {}): void {
  backdrop(p, pic.bg);
  for (const [id, x, y, s, options] of pic.items) PROPS[id as PropId](p.at(x, y, s), options ?? {}, w);
  if (pic.bg === 'wet') for (let i = 0; i < 26; i++) { const x = -0.5 + dab(i, 5); const y = -0.5 + ((dab(i, 6) + w.t * 0.7) % 1) * 0.92; p.line([[x, y], [x - 0.02, y + 0.07]], '#b9cdda', 0.007); }
}

/** An old photograph loses its colour, though not quite all of it. */
function aged(p: Pen, x: number, y: number, w: number, h: number): void {
  const c = p.ctx; c.save(); c.globalCompositeOperation = 'saturation'; p.fade(0.72, () => { p.rect(x, y, w, h, '#808080'); }); c.globalCompositeOperation = 'multiply'; p.rect(x, y, w, h, '#f4e4c4'); c.restore();
}

export function drawPhoto(p: Pen, pic: Picture, w: Looks, turn = 0): void {
  p.turned(0, 0, turn, (q) => {
    q.rect(-0.55, -0.53, 1.14, 1.2, 'rgba(0,0,0,0.25)', 0.01).rect(-0.57, -0.57, 1.14, 1.2, '#fbf8ef', 0.012, INK, 0.018);
    q.inside(-0.5, -0.5, 1, 1, () => { drawPicture(q, pic, w); if (w.year < 1967) aged(q, -0.5, -0.5, 1, 1); });
    q.rect(-0.5, -0.5, 1, 1, undefined, 0, INK, 0.012);
  });
}

/** A thing lies in a clear bag with a tag, or on a card in the days before bags. */
export function drawThing(p: Pen, pic: Picture, w: Looks, turn = 0): void {
  p.turned(0, 0, turn, (q) => {
    if (w.year >= 1978) q.rect(-0.56, -0.6, 1.12, 1.22, 'rgba(232,242,244,0.6)', 0.04, INK, 0.014).rect(-0.56, -0.6, 1.12, 0.1, '#c0392b', 0.02, INK, 0.012).line([[-0.44, -0.4], [-0.44, 0.46]], 'rgba(255,255,255,0.8)', 0.02);
    else { q.rect(-0.54, -0.54, 1.1, 1.14, 'rgba(0,0,0,0.2)').rect(-0.56, -0.57, 1.12, 1.16, '#d8c39a', 0.01, INK, 0.018); q.line([[0.38, -0.57], [0.52, -0.78]], '#8a2f22', 0.014); }
    drawPicture(q.at(0, 0.02, 0.92), pic, w);
  });
}
export function drawExhibit(p: Pen, e: Exhibit, w: Looks, turn = 0): void { (e.kind === 'photo' ? drawPhoto : drawThing)(p, e.pic, w, turn); }
