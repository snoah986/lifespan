/**
 * Public Life tab: fame is its own system now, with the studio tools beside it. Nothing here is stacked inside Career.
 */
import type { Game } from '../engine/game';
import { fameProfile } from '../paths/fame';
import { PathsPanel } from './PathsPanel';
import { ProjectStudio } from './ProjectStudio';
import { PanelHead, Pill, Pills } from './kit';

export function PublicLifePanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const path = game.state.player.paths.fame;
  const profile = fameProfile(game.sim);
  return (
    <div className="public-life">
      <PanelHead kicker="Public life" title="Fame, press and the work">
        <p className="meta">
          {path.active
            ? `${profile.tierLabel} · known for ${profile.knownFor.toLowerCase()}. ${profile.loveWord} by the public, ${profile.heatWord.toLowerCase()}.`
            : 'Not famous yet. Music, sport, scandal or a good story can all start it.'}
        </p>
        <Pills>
          <Pill label="Love" value={`${profile.love}/100`} tone={profile.love >= 50 ? 'good' : 'bad'} />
          <Pill label="Credibility" value={`${profile.credibility}/100`} tone="accent" />
          <Pill label="Press" value={profile.heatWord} tone={path.heat >= 60 ? 'bad' : 'neutral'} />
        </Pills>
      </PanelHead>
      <PathsPanel game={game} onChange={onChange} onPlay={onPlay} paths={['fame']} heading="Fame" />
      <ProjectStudio game={game} onChange={onChange} />
    </div>
  );
}
