/**
 * Plan the next record, film, tour or book: who is on it, whose deal, where it comes out and what goes on promoting it.
 * The offers and the rules are in paths/fame.ts; the plan is used by the next piece of work.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, multiply } from '../engine/money';
import { creativeCollaborators, fameCareerProjects, creativeDealOffers, creativeFormats, musicReleasePlatforms, resolveCreativeProjectPlan, type CreativeDealId, type CreativeProjectInput } from '../paths/fame';
import { Action, Field, Group } from './kit';

const ROLLOUTS = [['underground', 'Quietly, to people who care'], ['mainstream', 'Everywhere at once'], ['beef', 'By picking a fight'], ['message', 'With something to say']] as const;
const words = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

const STAGE = {
  offer: 'An offer is waiting for your answer', draft: 'Writing the first draft', revision: 'Rewriting', submission: 'With the publishers',
  production: 'Filming', premiere: 'Finished, waiting to open', release: 'About to come out',
} as const;

/** Books and screen work that take months: where each one is, whose it is, and when you hear next. */
export function UnderWay({ game }: { game: Game }) {
  const list = fameCareerProjects(game.sim);
  if (!list.length) return null;
  return (
    <Group title="Under way">
      {list.map((x) => {
        const weeks = Math.max(0, Math.ceil((x.nextStepDay - game.state.day) / 7));
        return (
          <p key={x.id}>
            <strong>{x.title}</strong>, a {x.kind} about {x.subject}. {STAGE[x.stage]}{x.stage === 'offer' ? '' : weeks > 1 ? `, news in about ${weeks} weeks` : ', news any day'}. {x.rights === 'You keep them' ? 'You own it' : `The ${x.lane === 'author' ? 'publisher' : 'studio'} owns it`}, and you get {x.royaltySharePercent}% of what it earns.
          </p>
        );
      })}
    </Group>
  );
}

export function ProjectStudio({ game, onChange }: { game: Game; onChange: () => void }) {
  const { sim } = game;
  const formats = creativeFormats(sim);
  const [format, setFormat] = useState(formats[0] ?? '');
  const [genre, setGenre] = useState('');
  const [who, setWho] = useState('');
  const [rollout, setRollout] = useState<CreativeProjectInput['rollout']>('underground');
  const [deal, setDeal] = useState<CreativeDealId>('independent');
  const [platform, setPlatform] = useState('');
  const [pr, setPr] = useState<CreativeProjectInput['pr']>('protect');
  const [weeks, setWeeks] = useState(0);
  const [said, setSaid] = useState('');
  const p = game.state.creativeProject;
  const music = game.state.player.paths.fame.lane === 'music';
  if (!formats.length) return null;
  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, { date: game.state.day });
  if (p) {
    return (
      <Group title="Your next release" meta={words(p.format)}>
        <p>{[p.genre, p.collaborator && `with ${p.collaborator}`, p.platform && `out on ${p.platform}`].filter(Boolean).join(', ')}. {p.mastersOwner === 'label' ? 'The label owns the recording' : 'You own it'}{p.royaltyShareBp !== undefined && p.royaltyShareBp < 10_000 ? ` and you get ${p.royaltyShareBp / 100}% of what it earns.` : '.'}</p>
        <p className="note">Make it from the moves on this page. The plan is used by the next thing you put out.</p>
      </Group>
    );
  }
  const people = creativeCollaborators(sim);
  const platforms = music ? musicReleasePlatforms(sim) : [];
  const offers = creativeDealOffers(sim);
  const week = sim.economy.averageWeeklyEarnings(game.state.country, game.state.day);
  return (
    <Group title="Plan your next release" collapsible open>
      <form onSubmit={(e) => {
        e.preventDefault();
        setSaid(resolveCreativeProjectPlan(sim, { format, genre, ...(who ? { collaboratorId: who } : {}), rollout, deal, ...(platform ? { platform } : {}), marketingWeeks: weeks, audience: '', pr }));
        onChange();
      }}>
        <div className="fields">
          <Field label="What you are making"><select data-nav value={format} onChange={(e) => setFormat(e.target.value)}>{formats.map((x) => <option key={x} value={x}>{words(x)}</option>)}</select></Field>
          <Field label="What it sounds or feels like"><input data-nav value={genre} onChange={(e) => setGenre(e.target.value)} maxLength={40} placeholder="Your own sound" /></Field>
          <Field label="Who is on it with you"><select data-nav value={who} onChange={(e) => setWho(e.target.value)}><option value="">Just you</option>{people.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.role.toLowerCase()}</option>)}</select></Field>
          {music && <Field label="Where it comes out"><select data-nav value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">Wherever will take it</option>{platforms.map((x) => <option key={x} value={x}>{words(x)}</option>)}</select></Field>}
          <Field label="How it arrives"><select data-nav value={rollout} onChange={(e) => setRollout(e.target.value as typeof rollout)}>{ROLLOUTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></Field>
          <Field label="With the papers"><select data-nav value={pr} onChange={(e) => setPr(e.target.value as typeof pr)}><option value="protect">Be careful what you say</option><option value="provocative">Say it anyway</option></select></Field>
          <Field label={`Spend on promotion: ${weeks ? money(multiply(week, weeks)) : 'nothing'}`} wide><input data-nav type="range" min={0} max={20} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} /></Field>
        </div>
        <fieldset className="deal-cards">
          <legend>Whose money</legend>
          {offers.map((o) => (
            <label key={o.id} className={deal === o.id ? 'on' : ''}>
              <input data-nav type="radio" name="deal" checked={deal === o.id} onChange={() => setDeal(o.id)} />
              <strong>{o.label}</strong>
              <span>{o.cashNow.units > 0n ? `${money(o.cashNow)} now` : 'Nothing now'}. You keep {o.royaltyPercent}%.</span>
              <small>{o.plain}</small>
            </label>
          ))}
        </fieldset>
        <Action submit label="Agree the plan" />
      </form>
      {said && <p className="note" role="status">{said}</p>}
    </Group>
  );
}
