/**
 * Paths take over the screen (docs/UI_DESIGN.md): crime, politics, football, the Crown, the law, service, a founder's
 * desk, the trading floor, an empire and the case files each get their own look. The rail folds to a strip, a banner
 * says who you are in that world and what it is costing, and Exit returns to the life.
 */
import type { ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { rankTitle } from '../../paths/types';
import { lawRankName } from '../../systems/law';
import { militarySummary } from '../../systems/military';
import { canPlanWar } from '../../systems/war';
import { branchWord } from '../militaryModel';
import { statWord } from './words';
import type { PageDef, PageId } from './sections';

export const TAKEOVER_PAGES = new Set<PageId>(['crime', 'football', 'politics', 'crown', 'law', 'service', 'spy', 'war', 'studio', 'cases']);

interface Banner {
  kicker: string;
  title: string;
  line: string;
  pills: { label: string; value: string; tone?: string }[];
  active: boolean;
}

const FALLBACK: Record<string, { kicker: string; title: string; line: string }> = {
  crime: { kicker: 'The other economy', title: 'The street', line: 'Nobody keeps minutes. Everybody keeps score.' },
  football: { kicker: 'The beautiful game', title: 'Pitch & locker room', line: 'Ninety minutes, a season, a career measured in knees.' },
  politics: { kicker: 'Public life', title: 'The chamber', line: 'A whip count, a constituency and a press office that never sleeps.' },
  crown: { kicker: 'The institution', title: 'The Crown', line: 'Duty first, and the papers second.' },
  law: { kicker: 'Chambers', title: 'The bar', line: 'Every brief is a reputation on loan.' },
  service: { kicker: 'In uniform', title: 'Service', line: 'Orders, postings and the people beside you.' },
  spy: { kicker: 'Intelligence', title: 'The station', line: 'Taskings from the wars, the year you live in and the countries that keep everyone awake.' },
  war: { kicker: 'War', title: 'The campaign room', line: 'A theatre map, a war aim and a plan for each month.' },
  studio: { kicker: 'Music and film', title: 'Label & studio', line: 'Sign them, release them, answer the phone when it goes wrong.' },
  cases: { kicker: 'The file room', title: 'Cases', line: 'Charges, investigations and what they found.' },
};

export function pathBanner(game: Game, page: PageId): Banner {
  const s = game.state;
  const base = FALLBACK[page] ?? { kicker: 'A path', title: page, line: '' };
  if (page === 'politics' && (s.politics?.office || s.politics?.campaign || s.politics?.regime || s.politics?.party)) return { ...base, pills: [], active: true };
  if (page === 'law' && s.law?.active) return { ...base, line: `${lawRankName(s, s.law.rank)} at ${s.law.firm}.`, pills: [], active: true };
  if (page === 'studio' && s.studio?.active) return { ...base, title: s.studio.name, pills: [], active: true };
  if (page === 'crown' && s.royalty?.active) return { ...base, pills: [], active: true };
  if (page === 'football' && s.player.football && !s.player.football.stopped) return { ...base, line: s.player.football.club, pills: [], active: true };
  if (page === 'crime' && s.player.paths.crime.active) {
    const heat = statWord('heat', s.player.paths.crime.heat, 'Heat');
    return { ...base, line: rankTitle('crime', s.player.paths.crime, s.region), pills: [{ label: 'Police heat', value: heat.word, tone: heat.tone }], active: true };
  }
  if (page === 'service' && s.service?.active) {
    const summary = militarySummary(game.sim);
    if (summary) {
      return {
        ...base,
        active: true,
        pills: [
          { label: 'Branch', value: branchWord(s.service.branch) },
          { label: 'Rank', value: summary.rank },
          ...(summary.command ? [{ label: 'Command', value: 'Held', tone: 'good' }] : []),
        ],
      };
    }
  }
  if (page === 'spy') {
    const open = (s.spy?.missions ?? []).filter((mission) => mission.status === 'open').length;
    const assets = (s.spy?.assets ?? []).filter((asset) => asset.active).length;
    if (open === 0 && assets === 0) return { ...base, line: `${base.line} Not part of this life yet.`, pills: [], active: false };
    return {
      ...base,
      active: true,
      pills: [
        { label: 'Open taskings', value: String(open), tone: open ? 'accent' : undefined },
        { label: 'Assets', value: String(assets) },
      ],
    };
  }
  if (page === 'war') {
    const active = (s.world?.wars ?? []).filter((war) => war.endedDay === undefined).length;
    if (active === 0) return { ...base, line: `${base.line} Not part of this life yet.`, pills: [], active: false };
    return {
      ...base,
      active: true,
      pills: [
        { label: 'At war', value: String(active), tone: 'bad' },
        ...(canPlanWar(game.sim) ? [{ label: 'Planning', value: 'Yours', tone: 'good' }] : []),
      ],
    };
  }
  if (page === 'cases') {
    const open = (s.justiceLedger ?? []).filter((c) => c.status === 'charged' || c.status === 'investigating').length;
    return { ...base, pills: [{ label: 'Open', value: open === 0 ? 'none' : String(open), tone: open ? 'warn' : undefined }], active: open > 0 };
  }
  return { ...base, line: `${base.line} Not part of this life yet.`, pills: [], active: false };
}

export function PathTakeover({ game, page, onExit, siblings = [], onPage, children }: { game: Game; page: PageId; onExit: () => void; siblings?: readonly PageDef[]; onPage?: (page: PageId) => void; children: ReactNode }) {
  const b = pathBanner(game, page);
  return (
    <div className={`takeover-body path-${page}${b.active ? ' path-active' : ''}`}>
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
