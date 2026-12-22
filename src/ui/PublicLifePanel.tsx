/** Fame / Public Life: a small set of focused rooms for work, deals, feuds and the people closest to the star. */
import { athleteForm } from '../systems/footballPay';
import { dealsOpen } from '../engine/earlyLife';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { formatDate } from '../engine/calendar';
import { ACTION_COOLDOWN_DAYS } from '../paths/paths';
import { fameProfile } from '../paths/fame';
import { factionsOf } from '../paths/crimeScale';
import { openCases } from '../engine/justiceLedger';
import { PathsPanel } from './PathsPanel';
import { ProjectStudio } from './ProjectStudio';
import { PanelHead, Pill, Pills } from './kit';
import { LegacyDesk } from './LegacyDesk';
import { Parties } from './LifestylePanel';

export const PUBLIC_LIFE_TABS = [
  { id: 'spotlight', label: 'Spotlight & PR', groups: ['', 'Choose a lane', 'Work', 'Press and PR', 'Public life', 'Redemption'] },
  { id: 'deals', label: 'Deals & Empire', groups: ['Deals', 'Shows and merch', 'Deals and empire', 'Politics and causes', 'Brand image'] },
  { id: 'beefs', label: 'Beefs & Scandals', groups: ['Beefs and scandals'] },
  { id: 'circle', label: 'Inner Circle', groups: ['Inner circle'] },
  { id: 'nights', label: 'Nights out', groups: ['__nights__'] },
] as const;
type TabId = (typeof PUBLIC_LIFE_TABS)[number]['id'];

function brandName(image: 'clean' | 'edgy' | 'outlaw'): string {
  return image === 'clean' ? 'Clean Star' : image === 'outlaw' ? 'Outlaw / Street' : 'Edgy';
}

export function PublicLifePanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const [chosenTab, setTab] = useState<TabId>('spotlight');
  const s = game.state;
  const path = s.player.paths.fame;
  // Deals & Empire waits for adulthood unless the star already has deals or a club stake.
  const tabs = PUBLIC_LIFE_TABS.filter((entry) => entry.id !== 'deals' || dealsOpen(game.sim));
  const tab: TabId = tabs.some((entry) => entry.id === chosenTab) ? chosenTab : 'spotlight';
  const profile = fameProfile(game.sim);
  const deals = (path.contracts ?? []).filter((deal) => deal.until > s.day);
  const latestRipples = (s.ripples ?? []).filter((ripple) => ripple.to.includes('fame')).slice(-2).reverse();
  const partner = path.powerCoupleId ? s.npcs[path.powerCoupleId] : undefined;
  const streetRival = factionsOf(s.player.paths.crime, s.day).filter((faction) => faction.diplomacy === 'open_war').sort((a, b) => a.relation - b.relation)[0];
  const openCase = openCases(game.sim).find((caseFile) => caseFile.perpetratorIds.includes(s.player.id));
  const dynamicRipples: string[] = [];
  if (path.active && s.player.paths.crime.active) dynamicRipples.push(streetRival && path.lane === 'music'
    ? `${streetRival.name} are at war with your crew. A diss track can bring the police, your rivals and your label into the same story.`
    : `Police heat is ${s.player.paths.crime.heat}. Lyrics, crew messages and public posts can join the two stories.`);
  if (path.active && openCase) dynamicRipples.push(`An open ${openCase.crimeType.replace(/_/g, ' ')} case can reach your fans, work and sponsors. Your public name is part of the file.`);
  if (path.active && s.politics?.campaign) dynamicRipples.push(path.brandImage === 'outlaw'
    ? `Your ${s.politics.campaign.district} campaign gets a crowd from your name, but your outlaw image is costing support.`
    : `Your name is helping the ${s.politics.campaign.district} campaign reach more people. A public row can drag support back down.`);
  const form = athleteForm(s);
  if (path.active && form !== undefined) dynamicRipples.push(form < 0.35
    ? 'Your form is dipping. The club may bench you, and sponsors are watching the same headlines.'
    : 'Your match form and your public image share the headlines. Big wins can lift your fans and sponsor offers.');
  if (path.lane === 'sports' && s.politics?.campaign) dynamicRipples.push(path.brandImage === 'outlaw'
    ? 'Your political backing is in the sports pages too. Sponsors are wary of the row around your name.'
    : 'Your political backing is in the sports pages too. Sponsors may like the crowd it brings, or ask you to keep quiet.');
  if (path.active && (s.business?.companies ?? []).some((company) => company.playerManaged && company.status === 'operating')) dynamicRipples.push(path.brandImage === 'outlaw'
    ? 'Your name can bring a bigger crowd to your companies. Clean-image deals may walk if the heat keeps rising.'
    : 'Your name can lift a company’s crowd and sales. Bad press can lower trust in both.');
  if (partner && path.active) dynamicRipples.push(`${partner.firstName} is part of the public story now. Joint deals can grow; a split can become tomorrow’s headline.`);
  const nextMove = path.lastActionDay !== undefined && s.day - path.lastActionDay < ACTION_COOLDOWN_DAYS ? path.lastActionDay + ACTION_COOLDOWN_DAYS : undefined;
  const rippleLines = [...latestRipples.map((ripple) => `${ripple.title}: ${ripple.text}`), ...dynamicRipples].slice(0, 4);

  return (
    <div className="public-life">
      <PanelHead kicker="Public Life" title="Fame, press and the work">
        <p className="meta">{path.active ? `${profile.tierLabel} · known for ${profile.knownFor.toLowerCase()}.` : 'Not famous yet. Sport, music, a big story or a bold move can start it.'}</p>
        <div className="fame-status" aria-label="Fame status">
          <Pills>
            <Pill label="Fame tier" value={profile.tierLabel} tone={path.active ? 'accent' : 'neutral'} />
            <Pill label="Love vs. heat" value={`${profile.love} love · ${path.heat} heat`} tone={profile.love >= path.heat ? 'good' : 'bad'} />
            <Pill label="Brand image" value={brandName(profile.brandImage)} tone={profile.brandImage === 'clean' ? 'good' : profile.brandImage === 'outlaw' ? 'bad' : 'accent'} />
            <Pill label="Active deals" value={`${deals.length}`} />
          </Pills>
        </div>
      </PanelHead>
      {path.active && <p className="meta move-cap" role="status">1 big move a month · {nextMove === undefined ? 'free now' : `next on ${formatDate(nextMove, s.region)}`}. Press, sponsors and rivals reply as cards.</p>}
      <section className="fame-ripples" aria-live="polite" aria-label="Active Ripples">
        <strong>Active Ripples</strong>
        {rippleLines.length ? <ul>{rippleLines.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ul> : <p>No big crossovers right now. Fame moves quietly until another part of life catches up.</p>}
      </section>
      <div className="sub-tabs" role="tablist" aria-label="Public Life sections">
        {tabs.map((entry) => <button key={entry.id} data-nav role="tab" type="button" aria-selected={tab === entry.id} className={tab === entry.id ? 'sub-tab active' : 'sub-tab'} onClick={() => setTab(entry.id)}>{entry.label}</button>)}
      </div>
      <div className="sub-tab-body" role="tabpanel" aria-label={PUBLIC_LIFE_TABS.find((entry) => entry.id === tab)?.label}>
        <PathsPanel game={game} onChange={onChange} onPlay={onPlay} paths={['fame']} heading={tab === 'spotlight' ? 'Your spotlight' : PUBLIC_LIFE_TABS.find((entry) => entry.id === tab)!.label} actionGroups={PUBLIC_LIFE_TABS.find((entry) => entry.id === tab)!.groups} />
        {tab === 'spotlight' && <ProjectStudio game={game} onChange={onChange} />}
        {tab === 'nights' && <Parties game={game} onChange={onChange} />}
        {tab === 'spotlight' && <LegacyDesk game={game} onChange={onChange} />}
        {tab === 'deals' && path.sportsClub && <section className="fame-deals"><h3>Club stake</h3><p>{path.sportsClub.name} · {path.sportsClub.stakePct}% owned · put in {formatMoney(path.sportsClub.investment, { date: s.day })}</p><p>Your sports profile brings fans, but club bills and poor seasons can still bite.</p></section>}
        {tab === 'deals' && deals.length > 0 && <section className="fame-deals"><h3>Deals running now</h3><ul>{deals.map((deal, index) => <li key={`${deal.kind}-${index}`}>{deal.label} · {deal.kind.replace(/_/g, ' ')}</li>)}</ul></section>}
        {tab === 'circle' && path.fameCircle?.length ? <section className="fame-deals"><h3>Your team</h3><ul>{path.fameCircle.map((member) => <li key={member.npcId}>{s.npcs[member.npcId] ? `${s.npcs[member.npcId]!.firstName} ${s.npcs[member.npcId]!.surname}` : 'A day-one friend'} · {member.role === 'day_one' ? 'day-one friend' : 'manager'} · loyalty {member.loyalty}/100</li>)}</ul></section> : null}
      </div>
    </div>
  );
}
