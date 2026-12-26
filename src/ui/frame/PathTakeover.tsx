/**
 * Paths take over the screen (docs/UI_DESIGN.md): crime, politics, the Crown, the law, service, a founder's
 * desk, the trading floor, an empire and the case files each get their own look. The rail folds to a strip, a banner
 * says who you are in that world and what it is costing, and Exit returns to the life.
 */
import { leaderKind } from '../../systems/realm';
import { rulerTitle } from '../../systems/lawmaking';
import { currentOffice } from '../../paths/politics';
import type { ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { rankTitle } from '../../paths/types';
import { casesAgainstYou } from '../YourCase';
import { canPlanWar } from '../../systems/war';
import { servingAs } from '../../systems/uniform';
import { statWord } from './words';
import type { PageDef, PageId } from './sections';

export const TAKEOVER_PAGES = new Set<PageId>(['crime', 'politics', 'crown', 'law', 'service', 'war', 'studio', 'cases']);

interface Banner {
  kicker: string;
  title: string;
  line: string;
  pills: { label: string; value: string; tone?: string }[];
  active: boolean;
  /** One line high, for a page that needs the room. */
  slim?: boolean;
}

const FALLBACK: Record<string, { kicker: string; title: string; line: string }> = {
  crime: { kicker: 'The other economy', title: 'The street', line: 'Nobody keeps minutes. Everybody keeps score.' },
  politics: { kicker: 'Government & law', title: 'Politics', line: 'Who runs things, and how you might.' },
  crown: { kicker: 'The institution', title: 'The Crown', line: 'Duty first, and the papers second.' },
  law: { kicker: 'Government & law', title: 'The law', line: 'Somebody else’s worst day, on your desk by nine.' },
  service: { kicker: 'In uniform', title: 'Service', line: 'Orders, postings and the people beside you.' },
  studio: { kicker: 'Music and film', title: 'Label & studio', line: 'Other people’s talent, and your money.' },
  cases: { kicker: 'Government & law', title: 'Your case', line: 'What they say you did, and what happens next.' },
};

export function pathBanner(game: Game, page: PageId): Banner {
  const s = game.state;
  // War is a tab on Politics and wears the same title.
  if (page === 'war') return pathBanner(game, 'politics');
  const base = FALLBACK[page] ?? { kicker: 'A path', title: page, line: '' };
  if (page === 'politics' && leaderKind(s)) return { ...base, title: s.politics?.regime ? rulerTitle(s) : currentOffice(s)!.title, line: '', pills: [], active: true, slim: true };
  if (page === 'politics' && (s.politics?.office || s.politics?.campaign || s.politics?.regime || s.politics?.party)) return { ...base, pills: [], active: true };
  if (page === 'politics' || page === 'studio' && !s.studio?.active) return { ...base, pills: [], active: false };
  if (page === 'law') return { ...base, pills: [], active: Boolean(s.law?.active) };
  if (page === 'studio' && s.studio?.active) return { ...base, title: s.studio.name, pills: [], active: true };
  if (page === 'crown' && s.royalty?.active) return { ...base, pills: [], active: true };
  if (page === 'crime' && s.player.paths.crime.active) {
    const heat = statWord('heat', s.player.paths.crime.heat, 'Heat');
    return { ...base, line: rankTitle('crime', s.player.paths.crime, s.region), pills: [{ label: 'Police heat', value: heat.word, tone: heat.tone }], active: true };
  }
  if (page === 'service') return { ...base, ...(servingAs(s) === 'intelligence' ? { kicker: 'A post in government', title: 'The office', line: 'As far as your family knows, it is paperwork.' } : servingAs(s) ? {} : { line: 'A wage, a rank, somewhere to be sent, and people to be sent there with. Not part of this life yet.' }), pills: [], active: Boolean(servingAs(s)) };
  if (page === 'cases') return { ...base, pills: [], active: casesAgainstYou(s).length > 0 };
  return { ...base, line: `${base.line} Not part of this life yet.`, pills: [], active: false };
}

export function PathTakeover({ game, page, onExit, siblings = [], onPage, children }: { game: Game; page: PageId; onExit: () => void; siblings?: readonly PageDef[]; onPage?: (page: PageId) => void; children: ReactNode }) {
  const b = pathBanner(game, page);
  return (
    <div className={`takeover-body path-${page}${b.active ? ' path-active' : ''}${b.slim ? ' path-slim' : ''}`}>
      <header className="takeover-banner">
        <div className="takeover-id">
          <p className="takeover-kicker">{b.kicker}</p>
          <h1 className="takeover-title">{b.title}</h1>
          {b.line && <p className="takeover-line">{b.line}</p>}
        </div>
        {b.pills.length > 0 && (
          <dl className="takeover-pills">
            {b.pills.map((p) => (
              <div key={p.label} className={p.tone ? `tone-${p.tone}` : ''}>
                <dt>{p.label}</dt>
                <dd>{p.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <button data-nav className="takeover-exit" onClick={onExit}>
          Back to the life
        </button>
      </header>
      {siblings.length > 1 && onPage && (
        <nav className="takeover-pages" aria-label="More in this section">
          {siblings.map((p) => (
            <button key={p.id} data-nav className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined} onClick={() => onPage(p.id)}>
              {p.label}
            </button>
          ))}
        </nav>
      )}
      <div className="takeover-content">{children}</div>
    </div>
  );
}
