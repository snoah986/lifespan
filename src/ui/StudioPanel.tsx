/** Your label or film company: who is signed, what is coming out, what came out, and who is up the stairs asking. */
import { useState } from 'react';
import { formatDate } from '../engine/calendar';
import type { Game } from '../engine/game';
import { advanceCost, answerTrouble, closeStudio, dropTalent, greenlight, hopefuls, releaseBlocker, releaseCost, releaseMonths, royaltiesMonthly, signBlocker, signTalent, startCost, startStudio, studioView, weeksOf, type ReleaseKind, type ReleaseSize, type StudioKind } from '../systems/studio';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { Action, Field, Group, adultReason, cashOf, fundsReason } from './kit';
import './studio.css';

const known = (fame: number) => (fame >= 75 ? 'famous' : fame >= 55 ? 'getting known' : fame >= 35 ? 'known in the right pubs' : 'unknown');
const SIZES: { id: ReleaseSize; label: string }[] = [{ id: 'small', label: 'Do it cheaply' }, { id: 'proper', label: 'Do it properly' }, { id: 'everything', label: 'Bet everything on it' }];

export function StudioPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const { sim } = game;
  const s = game.state;
  const studio = studioView(s);
  const [note, setNote] = useState<string>();
  const [kind, setKind] = useState<StudioKind>('label');
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string>();
  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const act = (r: { ok: boolean; text: string }) => { setNote(r.text); onChange(); };
  if (!studio) {
    const age = adultReason(game, 18, 'Running a label');
    return (
      <div className="studio">
        <p className="studio-lede">Two rooms, a telephone and somebody else’s talent. Most of what you put out will lose money. One thing might pay for all of it.</p>
        <div className="family-subtabs" role="group" aria-label="What to open">
          {(['label', 'studio'] as const).map((k) => <button key={k} data-nav type="button" aria-pressed={kind === k} className={`seg${kind === k ? ' active' : ''}`} onClick={() => setKind(k)}>{k === 'label' ? 'A record label' : 'A film company'}</button>)}
        </div>
        <Field label="What it is called"><input data-nav value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={kind === 'label' ? 'Second Take Records' : 'Lantern Pictures'} /></Field>
        <Action label={`Open the doors, ${cashOf(game, startCost(sim))}`} hint="The lease, a lawyer and a sign." primary reason={age ?? locked ?? fundsReason(game, startCost(sim))} onClick={() => act(startStudio(sim, kind, name))} />
        {note && <p className="shift-note" role="status">{note}</p>}
      </div>
    );
  }
  const kinds: { id: ReleaseKind; label: string }[] = studio.kind === 'label' ? [{ id: 'album', label: 'A record' }, { id: 'tour', label: 'A tour' }] : [{ id: 'film', label: 'A film' }];
  const coming = studio.projects.filter((p) => p.status === 'greenlit');
  const out = studio.projects.filter((p) => p.status === 'released').reverse();
  const royal = royaltiesMonthly(sim);
  const heard = hopefuls(sim);
  const signWhy = locked ?? signBlocker(sim);
  return (
    <div className="studio">
      <p className="studio-lede">{studio.reputation >= 70 ? 'People cross town to be turned down by you.' : studio.reputation >= 45 ? 'People in the business know the name, and return the calls.' : studio.reputation >= 25 ? 'The name means a little, to a few.' : 'The name on the door makes people wince.'} {royal.units > 0n && `What you have already put out brings in ${cashOf(game, royal)} a month.`}</p>
      {note && <p className="shift-note" role="status">{note}</p>}
      {studio.trouble && (
        <Group title="In the papers" tone="active">
          <p>{studio.trouble.text}</p>
          <div className="acts">
            <Action label="Stand by them" hint="They will remember it. So will the papers." reason={locked} onClick={() => act(answerTrouble(sim, 'stand_by'))} />
            <Action label="Make them say sorry" hint="It ends the story. They will not thank you." reason={locked} onClick={() => act(answerTrouble(sim, 'apologise'))} />
            <Action label="Let them go" hint="Quick, clean, and noticed." reason={locked} onClick={() => act(answerTrouble(sim, 'drop'))} />
          </div>
        </Group>
      )}
      <Group title="Signed to you">
        {studio.roster.length === 0 && <p className="meta">Nobody yet.</p>}
        <ul className="studio-people">
          {studio.roster.map((t) => {
            const npc = t.npcId ? s.npcs[t.npcId] : undefined;
            const busy = coming.find((p) => p.lead === t.name);
            return (
              <li key={t.id}>
                {npc && <Portrait who={subjectOf(npc, s.day)} size={52} />}
                <div>
                  <strong>{npc ? <PersonLink id={npc.id}>{t.name}</PersonLink> : t.name}</strong>
                  <p className="meta">{t.genre.replace(/^./, (c) => c.toUpperCase())}, {known(t.fame)}.{npc && npc.relationship < 5 ? ' Not happy with you.' : ''}{busy ? ` Finishing ${busy.title}, due ${formatDate(busy.readyDay, s.region)}.` : ''}</p>
                </div>
                {!busy && <button data-nav type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? undefined : t.id)}>{open === t.id ? 'Not now' : 'Put something out'}</button>}
                {!busy && open === t.id && (
                  <div className="studio-plan">
                    {kinds.map((k) => (
                      <div key={k.id}>
                        <h4>{k.label}</h4>
                        <div className="acts">
                          {SIZES.map((z) => <Action key={z.id} label={`${z.label}, ${cashOf(game, releaseCost(sim, k.id, z.id))}`} hint={`Out in ${releaseMonths(z.id)} months.`} reason={locked ?? releaseBlocker(sim, t.id, k.id, z.id)} onClick={() => { setOpen(undefined); act(greenlight(sim, k.id, t.id, z.id)); }} />)}
                        </div>
                      </div>
                    ))}
                    <button data-nav type="button" className="link" disabled={Boolean(locked)} onClick={() => act(dropTalent(sim, t.id))}>Let {t.name.split(' ')[0]} go</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Group>
      {heard.length > 0 && (
        <Group title="Heard this season" meta={`An advance is ${cashOf(game, advanceCost(sim))}`}>
          <ul className="studio-people">
            {heard.map((h) => <li key={h.id}><div><strong>{h.name}, {h.age}</strong><p className="meta">{h.what.replace(/^./, (c) => c.toUpperCase())}, {known(h.fame)}.</p></div><button data-nav type="button" disabled={Boolean(signWhy)} title={signWhy} onClick={() => act(signTalent(sim, h.id))}>Sign {h.first}</button></li>)}
          </ul>
        </Group>
      )}
      {out.length > 0 && (
        <Group title="What came out">
          <ul className="studio-out">
            {out.slice(0, 12).map((p) => {
              const made = weeksOf(sim, Math.abs((p.result?.revenueWeeks ?? 0) - p.budgetWeeks));
              const lost = (p.result?.revenueWeeks ?? 0) < p.budgetWeeks;
              return <li key={p.id}><div><strong>{p.title}</strong><p className="meta">{p.lead}. {p.result?.note}{p.result?.chart ? ` Number ${p.result.chart}.` : ''}</p></div><span className={lost ? 'studio-lost' : 'studio-made'}>{lost ? 'Lost' : 'Made'} {cashOf(game, made)}</span></li>;
            })}
          </ul>
        </Group>
      )}
      <button data-nav type="button" className="link" disabled={Boolean(locked)} onClick={() => act(closeStudio(sim))}>Close {studio.name}</button>
    </div>
  );
}
