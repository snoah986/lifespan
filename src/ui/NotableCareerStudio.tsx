import { useMemo, useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import type { CareerTacticalEdge, NotableCareerId, ServiceBranch } from '../engine/state';
import { startCampaign } from '../paths/politics';
import { officeById, officeGate, officeLadder } from '../paths/politicsOffices';
import { politicsContext } from '../paths/politics';
import { startLawCareer } from '../systems/law';
import { startService, SERVICE_BRANCH_LABELS } from '../systems/service';
import { startStudio } from '../systems/studio';
import { startVenture } from '../systems/venture';
import { NOTABLE_CAREERS, approachOdds, careerProgress, entryBlocker, edgeLabel, notableCareerActive, prepareNotableCareer, resolveNotableEntry, trainNotableCareer, type TacticalApproach } from '../systems/notableCareers';
import { Action, Meter, PanelHead, Pill, Pills } from './kit';
import type { DrawerTab } from '../engine/earlyLife';
import { byRegion } from '../world/countries';

type CareerWorkspaceTab = DrawerTab | 'football' | 'custody' | 'later';

const WORKSPACE_TAB: Record<NotableCareerId, CareerWorkspaceTab> = {
  football: 'football', military: 'empire', politics: 'politics', law: 'law', tech: 'empire', music_film: 'empire', royalty: 'crown', syndicate: 'crime', finance: 'business',
};

const EDGES: Record<NotableCareerId, readonly CareerTacticalEdge[]> = {
  football: ['precision', 'command', 'public'], military: ['command', 'numbers', 'quiet'], politics: ['public', 'command', 'numbers'],
  law: ['casework', 'numbers', 'public'], tech: ['prototype', 'public', 'numbers'], music_film: ['rollout', 'public', 'precision'],
  royalty: ['duty', 'public', 'quiet'], syndicate: ['quiet', 'command', 'public'], finance: ['numbers', 'public', 'command'],
};

function activeDetail(game: Game, id: NotableCareerId): string {
  const s = game.state;
  switch (id) {
    case 'football': { const f = s.player.football; return `${f?.club ?? 'Club'} · ${['Grassroots', 'Top grassroots', 'Non-league', 'Academy', 'Professional'][f?.tier ?? 0]} · ${game.football().pay}/week`; }
    case 'military': return s.service?.active ? `${SERVICE_BRANCH_LABELS[s.service.branch]} · rank ${s.service.rank} · morale ${s.service.morale}%` : `${s.player.paths.military.active ? 'Armed forces' : 'Intelligence'} · rank ${Math.max(s.player.paths.military.rank, s.player.paths.intelligence.rank)}`;
    case 'politics': return (s.politics?.office?.officeId && officeById(s.politics.office.officeId)?.title) ?? (s.politics?.campaign ? `Campaign · ${s.politics.campaign.office}` : 'Campaign desk');
    case 'law': return s.law?.active ? `${s.law.firm} · ${s.law.wins} wins / ${s.law.losses} losses` : 'Legal job on record';
    case 'tech': return s.venture ? `${s.venture.name} · ${s.venture.stage} · ${s.venture.equityPct}% founder stake` : 'Founder company';
    case 'music_film': return s.studio?.active ? `${s.studio.name} · ${s.studio.roster.length} on the roster` : `${s.player.paths.fame.works?.length ?? 0} releases · ${s.player.paths.fame.rank} fame tier`;
    case 'royalty': return `${s.royalty?.title ?? 'Royal household'} · favour ${Math.round(s.royalty?.publicApproval ?? 0)}%`;
    case 'syndicate': return `${s.syndicate?.name ?? 'Crew'} · heat ${Math.round(s.player.paths.crime.heat)} · ${formatMoney(s.player.paths.crime.stash ?? s.player.money, { date: s.day })} dirty cash`;
    case 'finance': return `${s.player.job?.careerId === 'analyst' ? 'Investment analyst' : 'Finance role'} · ${formatMoney(game.jobMarket().vacancies.find((v) => v.career.id === 'analyst')?.pay ?? s.player.money, { date: s.day })}/week`;
  }
}

function incoming(game: Game, id: NotableCareerId): boolean {
  return (game.state.careerDevelopment?.outreachSeen ?? []).includes(id);
}

export function NotableCareerStudio({ game, onChange, onJump }: { game: Game; onChange: () => void; onJump: (tab: CareerWorkspaceTab) => void }) {
  const [selected, setSelected] = useState<NotableCareerId>();
  const [approachId, setApproachId] = useState<Record<string, string>>({});
  const [officeId, setOfficeId] = useState('');
  const [branch, setBranch] = useState<ServiceBranch>('army');
  const [mode, setMode] = useState<'artist' | 'studio'>('artist');
  const [note, setNote] = useState<string>();
  const [working, setWorking] = useState(false);
  const defs = NOTABLE_CAREERS;
  const def = defs.find((item) => item.id === selected);
  const approaches = def?.approaches ?? [];
  const selectedApproach = def?.approaches.find((item) => item.id === approachId[def.id]) ?? def?.approaches[0];
  const officeChoices = useMemo(() => {
    if (!def || def.id !== 'politics') return [];
    return officeLadder(byRegion(game.state.region, { uk: 'UK', us: 'US' })).filter((office) => office.entry === 'election' && office.rank === 0 && officeGate(office, politicsContext(game.sim)).open);
  }, [def?.id, game]);

  const openScene = (id: NotableCareerId) => {
    setSelected(id); setNote(undefined); setApproachId((current) => ({ ...current, [id]: NOTABLE_CAREERS.find((entry) => entry.id === id)!.approaches[0].id }));
  };

  const pursue = () => {
    if (!def || !selectedApproach || game.blocked || game.state.ended) return;
    setWorking(true);
    const result = resolveNotableEntry(game.sim, def.id, selectedApproach);
    if (!result.ok) {
      setNote(`${result.text} Odds were ${Math.round(result.odds * 100)}%.`);
      onChange(); setWorking(false); return;
    }
    let outcome = '';
    try {
      switch (def.id) {
        case 'football': outcome = game.footballAction('join') ?? 'The club could not complete the registration.'; break;
        case 'military': outcome = startService(game.sim, branch).text; break;
        case 'politics': {
          const office = officeById(officeId || officeChoices[0]?.id);
          if (!office) { outcome = 'No local seat is open yet. Build support and come back.'; break; }
          const campaign = startCampaign(game.sim, { officeId: office.id, district: office.seat, planks: ['housing', 'jobs'], funding: 'grassroots', groundGame: 65, media: 25 });
          outcome = `Campaign launched for ${campaign.office} in ${campaign.district}.`;
          break;
        }
        case 'law': outcome = startLawCareer(game.sim).text; break;
        case 'tech': outcome = startVenture(game.sim, 'First Light Labs', 'A tool people need', true).text; break;
        case 'music_film': {
          if (mode === 'studio') outcome = startStudio(game.sim, 'label', 'After Hours Studio').text;
          else if (!game.takePathAction('fame_start')) outcome = 'The first break did not land. Check the door and try again later.';
          else outcome = 'You stepped into public life. Your first release is yours to make.';
          break;
        }
        case 'royalty': outcome = 'The Crown Chamber is already part of your life.'; break;
        case 'syndicate': outcome = game.takePathAction('crime_join') ? 'The crew has let you in. Every move from here adds risk.' : 'The introduction fell through. Check your standing and heat.'; break;
        case 'finance': outcome = game.applyForJob('analyst', 0) ?? 'The desk was not ready to make an offer. Build your grades and try again later.'; break;
      }
      setNote(`${result.text} ${outcome}`);
      onChange();
    } catch (error) {
      setNote(`${result.text} ${(error as Error).message}`);
      onChange();
    } finally {
      setWorking(false);
    }
  };

  const train = (id: NotableCareerId) => { const result = trainNotableCareer(game.sim, id); setNote(result.text); onChange(); };
  const prep = (id: NotableCareerId, edge: CareerTacticalEdge) => { const result = prepareNotableCareer(game.sim, id, edge); setNote(result.text); onChange(); };

  return <section className="notable-career-studio">
    <PanelHead kicker="Notable careers · 2020 / Present" title="Pick a room. Make your name." />
    <div className="notable-studio-intro"><p>Big paths start with a real audition, board or pitch. Train, manage your load, then choose one edge before the next big scene.</p><span className="notable-priority"><i /> Priority transmissions bring offers when your record gets noticed.</span></div>
    {note && <p className="shift-note" role="status">{note}</p>}
    <div className="notable-career-grid">
      {defs.map((item) => {
        const active = notableCareerActive(game.sim, item.id);
        const blocker = entryBlocker(game.sim, item.id);
        const prog = careerProgress(game.sim, item.id);
        const offer = incoming(game, item.id);
        if (item.id === 'royalty' && !active) return null;
        return <article key={item.id} className={`notable-career-card accent-${item.accent}`}>
          <header><div><span className="notable-mark">{item.scene}</span><h3>{item.title}</h3></div><span className={`notable-status ${active ? 'is-active' : blocker ? 'is-locked' : offer ? 'is-offer' : ''}`}>{active ? 'In play' : offer ? 'Offer in' : blocker ? 'Build first' : 'Open door'}</span></header>
          <strong className="notable-workspace-name">{item.workspace}</strong>
          <p className="notable-career-blurb">{active ? activeDetail(game, item.id) : offer ? 'A scout or recruiter has asked to meet. Prep before you answer.' : item.approaches[0].detail}</p>
          <div className="notable-meters"><Meter label="Readiness" value={prog.readiness} tone="good" /><Meter label="Load" value={prog.load} tone={prog.load >= 75 ? 'bad' : 'accent'} word={prog.load >= 75 ? 'red zone' : prog.load >= 45 ? 'building' : 'fresh'} /></div>
          {prog.tacticalEdge && <p className="notable-edge">Tactical edge ready · {edgeLabel(prog.tacticalEdge)}</p>}
          <footer>
            <button data-nav type="button" onClick={() => train(item.id)} disabled={Boolean(game.blocked) || game.state.ended}>Train · {item.training}</button>
            {active ? <button data-nav type="button" className="notable-open" onClick={() => onJump(WORKSPACE_TAB[item.id])}>Open workspace <span>↗</span></button> : <button data-nav type="button" className="notable-open" disabled={Boolean(blocker) || Boolean(game.blocked) || game.state.ended} title={blocker} onClick={() => openScene(item.id)}>{offer ? 'Answer the offer' : 'Enter the scene'} <span>↗</span></button>}
          </footer>
        </article>;
      })}
    </div>

    {def && selectedApproach && <div className="career-scene-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !working) setSelected(undefined); }}>
      <section className={`career-entry-scene accent-${def.accent}`} role="dialog" aria-modal="true" aria-labelledby="career-scene-title">
        <header><div><p className="eyebrow">ENTRY SCENE · {def.workspace}</p><h2 id="career-scene-title">{def.scene}</h2></div><button data-nav onClick={() => setSelected(undefined)} disabled={working}>Close</button></header>
        <p>{def.approaches[0].detail} Your visible skills, school record, training and preparation all shape the odds.</p>
        {def.id === 'military' && <label className="field"><span className="field-label">Route</span><select value={branch} onChange={(event) => setBranch(event.target.value as ServiceBranch)}>{Object.entries(SERVICE_BRANCH_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
        {def.id === 'politics' && <label className="field"><span className="field-label">First seat</span><select value={officeId} onChange={(event) => setOfficeId(event.target.value)}>{officeChoices.map((office) => <option key={office.id} value={office.id}>{office.title} · {office.seat}</option>)}</select></label>}
        {def.id === 'music_film' && <div className="notable-approach-list"><button data-nav aria-pressed={mode === 'artist'} onClick={() => setMode('artist')}>Performer · go public first</button><button data-nav aria-pressed={mode === 'studio'} onClick={() => setMode('studio')}>Studio · build a roster</button></div>}
        <div className="career-approaches" role="group" aria-label="Choose your approach">
          {approaches.map((tactic: TacticalApproach) => <button data-nav key={tactic.id} aria-pressed={selectedApproach.id === tactic.id} className={selectedApproach.id === tactic.id ? 'selected' : ''} onClick={() => setApproachId((current) => ({ ...current, [def.id]: tactic.id }))}><strong>{tactic.label}</strong><span>{tactic.detail}</span><b>{Math.round(approachOdds(game.sim, def.id, tactic) * 100)}% chance</b></button>)}
        </div>
        <div className="career-scene-prep"><div><span>Load</span><b>{Math.round(careerProgress(game.sim, def.id).load)}%</b></div><div><span>Readiness</span><b>{Math.round(careerProgress(game.sim, def.id).readiness)}%</b></div><div><span>Prepared edge</span><b>{careerProgress(game.sim, def.id).tacticalEdge ? edgeLabel(careerProgress(game.sim, def.id).tacticalEdge!) : 'None'}</b></div></div>
        <details className="career-edge-picker"><summary data-nav>Lock one tactical edge</summary><div>{EDGES[def.id].map((edge) => <button data-nav key={edge} onClick={() => prep(def.id, edge)}>{edgeLabel(edge)}</button>)}</div></details>
        <Action label={working ? 'The board is deciding…' : `Go to ${def.scene}`} hint="Your entry can open a new career, or close the door for a while." reason={working ? 'The board is deciding.' : game.blocked ? 'Answer the card in front of you first.' : undefined} primary onClick={pursue} />
      </section>
    </div>}
  </section>;
}
