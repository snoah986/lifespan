/**
 * The world as the paper of record: this year's news, who is in charge, what things cost against the year you were born,
 * laws that came in, and people you know. Old years can be reread. Everything printed comes from the record or the save.
 */
import { lawsInForce, rulerTitle } from '../systems/lawmaking';
import { ruling } from '../systems/statutes';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { paperName } from '../engine/anchors';
import { dayFromYmd, formatDate, isoFromDay, yearOfDay } from '../engine/calendar';
import { formatMoney, type Money } from '../engine/money';
import { crackdownActive } from '../engine/worldView';
import { cityName, cityProfile, countryProfile, lawAppliesIn } from '../world/countries';
import { economyLine } from '../world/cycles';
import { holderOn } from '../world/offices';
import './newspaper.css';

interface Story { day: number; title: string; text: string }

export function NewspaperPage({ game }: { game: Game }) {
  const s = game.state;
  const born = yearOfDay(s.player.birthDay);
  const now = yearOfDay(s.day);
  const [year, setYear] = useState(now);
  const current = year === now;
  const day = current ? s.day : dayFromYmd(year, 12, 31);
  const inYear = (d: number) => yearOfDay(d) === year && d <= s.day;

  const stories: Story[] = [
    ...s.log.filter((l) => l.kind === 'history' && inYear(l.day)),
    ...(s.headlines ?? []).filter((h) => h.kind !== 'counterfactual' && inYear(h.day)),
  ].sort((a, b) => b.day - a.day);
  // The record leads; the weather in the money pages does not.
  const lead = stories.find((x) => 'eventId' in x) ?? stories[0];
  const rest = stories.filter((x) => x !== lead).slice(0, 8);
  const people = s.log.filter((l) => inYear(l.day) && l.kind !== 'history' && l.significance >= 3 && (l.npcIds?.length ?? 0) > 0).slice(-5).reverse();

  const leaders = [countryProfile(s.country).leader, cityProfile(s.city).leader].flatMap((leader): { title: string; name: string; party: string | undefined }[] => {
    if (!leader) return [];
    const reign = s.politics?.regime;
    if (reign && reign.since <= day && leader === countryProfile(s.country).leader) return [{ title: rulerTitle(s), name: 'You', party: undefined }];
    const mine = s.player.office;
    if (mine?.office === leader.office && mine.from <= day) return [{ title: leader.title, name: 'You', party: mine.party }];
    const holder = holderOn(game.sim.content.offices, leader.office, isoFromDay(day));
    return holder ? [{ title: leader.title, name: holder.name, party: holder.party }] : [];
  });

  const eco = game.sim.economy;
  const show = (m: Money | undefined, d: number) => (m ? formatMoney(m, { date: d }) : '—');
  /** Nobody quotes a house to the penny. */
  const whole = (text: string) => (/,/.test(text) ? text.replace(/\.\d\d½?$| \d+s.*$/, '') : text);
  const birthDay = s.player.birthDay;
  const costs: [string, (d: number) => Money | undefined][] = [
    ['A week’s average pay', (d) => eco.averageWeeklyEarnings(s.country, d)],
    [`A week’s rent in ${cityName(s.city)}`, (d) => eco.weeklyRent(s.country, d, s.city)],
    ['An average house', (d) => eco.averageHousePrice(s.country, d, s.city)],
  ];
  const a = eco.priceIndex(s.country, birthDay);
  const b = eco.priceIndex(s.country, day);

  const laws = [...game.sim.content.laws.values()].filter((law) =>
    lawAppliesIn(s.country, law) && (law.inForce ?? law.enacted).startsWith(String(year)) && s.lawOverrides[law.id] !== 'off'
    && !(law.divergence.mode === 'conditional' && s.brokenAnchors.includes(law.divergence.anchor))).slice(0, 4);

  const yours = lawsInForce(s).filter((l) => inYear(l.since));
  const changed = (s.anchorLog ?? []).filter((r) => inYear(r.day));
  const never = (s.headlines ?? []).filter((h) => h.kind === 'counterfactual' && inYear(h.day));
  const unrest = s.policyModifiers.unrestBp;

  return (
    <div className="news-page">
      <nav className="news-back" aria-label="Back copies">
        <button data-nav type="button" disabled={year <= born} onClick={() => setYear(year - 1)}>← {year - 1}</button>
        <label>
          Back copies{' '}
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {Array.from({ length: now - born + 1 }, (_, i) => now - i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button data-nav type="button" disabled={current} onClick={() => setYear(year + 1)}>{year + 1} →</button>
      </nav>
      <article className="news">
        <header className="news-mast">
          <h2>{paperName(s.region)}</h2>
          <p>{cityName(s.city)}, {current ? formatDate(s.day, s.region) : `the year in ${year}`}</p>
        </header>
        <div className="news-body">
          <div>
            {lead ? <><h3>{lead.title}</h3><p>{lead.text}</p></> : <><h3>A quiet {current ? 'year so far' : 'year'}</h3><p>The paper leads on the weather, and is right about it.</p></>}
            {rest.length > 0 && (
              <div className="news-more">
                {rest.map((x, i) => <article key={`${x.day}-${i}`}><b>{x.title}</b><p>{x.text}</p></article>)}
              </div>
            )}
            {(changed.length > 0 || never.length > 0) && (
              <>
                <h4>What went differently because of you</h4>
                {changed.map((r) => <p key={r.anchor}>{r.note ?? 'The record parts company with the history books.'}</p>)}
                {never.map((h, i) => <p key={i}><b>Never happened:</b> {h.title}</p>)}
              </>
            )}
          </div>
          <aside className="news-side">
            <h4>In charge</h4>
            {leaders.length === 0 ? <p>Nobody will say.</p> : leaders.map((l) => <p key={l.title}><b>{l.name}</b>, {l.title}{l.party ? ` (${l.party})` : ''}</p>)}
            <h4>What things cost</h4>
            <table className="news-costs">
              <thead><tr><td /><td>{born}</td>{year !== born && <td>{year}</td>}</tr></thead>
              <tbody>
                {costs.map(([label, at]) => <tr key={label}><th scope="row">{label}</th><td>{whole(show(at(birthDay), birthDay))}</td>{year !== born && <td>{whole(show(at(day), day))}</td>}</tr>)}
              </tbody>
            </table>
            {a && b && b / a >= 1.15 && <p>Shopping costs about {b / a < 10 ? (b / a).toFixed(1) : Math.round(b / a)} times what it did the year you were born.</p>}
            {current && <><h4>Money and work</h4><p>{economyLine(game.sim)}</p></>}
            {current && (crackdownActive(s) || unrest >= 400) && <><h4>On the streets</h4><p>{crackdownActive(s) ? 'The police are out in numbers and stopping people. ' : ''}{unrest >= 1000 ? 'There are angry crowds most nights.' : unrest >= 400 ? 'People are restless, and it shows after dark.' : ''}</p></>}
            {yours.length > 0 && <><h4>{ruling(s) ? 'By your order' : 'Your laws'}</h4>{yours.map(({ law, option }) => <p key={law.id}><b>{law.title}: {option.label.toLowerCase()}.</b> {option.does}</p>)}</>}
            {laws.length > 0 && <><h4>New laws</h4>{laws.map((law) => <p key={law.id}><b>{law.title}.</b> {law.summary}</p>)}</>}
            {people.length > 0 && <><h4>People you know</h4>{people.map((l, i) => <p key={i}><b>{l.title}.</b> {l.text}</p>)}</>}
          </aside>
        </div>
      </article>
    </div>
  );
}
