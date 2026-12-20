/** "The story, sold" (B-LP-02): memoir and heir hand-off, moved from the Profile page to the fame/press pages. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { MEMOIR_KINDS, groomHeir, heirPreview, heirSummary, legacyTitleFor, memoirEligible, releaseWork, worksOf } from '../systems/memoir';
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { Group } from './kit';

export function LegacyDesk({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const blocker = memoirEligible(game.sim);
  const works = worksOf(game.sim);
  const heir = heirSummary(game.sim);
  const packet = heirPreview(game.sim);
  const day = game.state.day;
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <Group title="The story, sold" meta={legacyTitleFor(game.sim)} collapsible open={Boolean(blocker) && works.length > 0}>
      <p className="meta">A memoir or docuseries cashes in the life. Defamation suits and cold-case units come with the same contract.</p>
      {works.map((work) => <p className="meta" key={`${work.kind}-${work.day}`}>{work.title} · {MEMOIR_KINDS[work.kind].label.toLowerCase()} · {yearOfDay(work.day)}</p>)}
      {blocker && <p className="meta">{blocker}</p>}
      {note && <p className="shift-note">{note}</p>}
      <div className="parenting-actions">
        {Object.entries(MEMOIR_KINDS).map(([kind, def]) => (
          <button key={kind} data-nav type="button" className="opening-apply" disabled={Boolean(blocker)} onClick={() => act(releaseWork(game.sim, kind as keyof typeof MEMOIR_KINDS))}>
            {def.label}
          </button>
        ))}
      </div>
      <p className="meta">{heir.note}</p>
      {heir.child && (
        <button data-nav type="button" className="link" disabled={!heir.ready} onClick={() => act(groomHeir(game.sim, heir.child!.id))}>
          Groom {heir.name} as the heir
        </button>
      )}
      {heir.groomed && (
        <p className="meta">
          The hand-off: {formatMoney(packet.cash, { date: day })} from the will · {formatMoney(packet.stash, { date: day })} hidden ·{' '}
          {packet.properties.length} propert{packet.properties.length === 1 ? 'y' : 'ies'} · {packet.rivals.length} enem{packet.rivals.length === 1 ? 'y' : 'ies'}.
        </p>
      )}
    </Group>
  );
}
