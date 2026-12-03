/**
 * The dashboard's street window (DESIGN.md §7.2): mounts the PixiJS street view and feeds it the current scene.
 */
import { useEffect, useMemo, useRef } from 'react';
import { seasonOf, yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { ratio } from '../engine/money';
import { buildStreet, type Wealth } from '../render/street/layout';
import { StreetView } from '../render/street/StreetView';

/** The household's money situation, in weeks of average earnings (era-proof). */
export function wealthOf(game: Game): Wealth {
  const s = game.state;
  const weeks = ratio(s.player.money, game.sim.economy.averageWeeklyEarnings('UK', s.day));
  if (weeks < 0) return 'struggling';
  if (weeks < 8) return 'getting_by';
  if (weeks < 80) return 'comfortable';
  return 'well_off';
}

export function StreetPanel({ game }: { game: Game }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<StreetView | undefined>(undefined);
  const s = game.state;
  const year = yearOfDay(s.day);
  const season = seasonOf(s.day);
  const wealth = wealthOf(game);
  const scene = useMemo(
    () => buildStreet({ seed: s.seed, neighbourhood: s.player.neighbourhood, socialClass: s.player.socialClass, year, season, wealth }),
    [s.seed, s.player.neighbourhood, s.player.socialClass, year, season, wealth],
  );

  useEffect(() => {
    let view: StreetView | undefined;
    let cancelled = false;
    void StreetView.create(hostRef.current!).then((v) => {
      if (cancelled) v.destroy();
      else {
        view = v;
        viewRef.current = v;
        v.show(sceneRef.current);
      }
    });
    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = undefined;
    };
  }, []);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  useEffect(() => viewRef.current?.show(scene), [scene]);

  const seasonName = season[0]!.toUpperCase() + season.slice(1);
  return (
    <section className="street" aria-label={`Your street: ${scene.streetName}, ${s.player.neighbourhood}`}>
      <div className="street-canvas" ref={hostRef} />
      <p className="street-caption">
        {scene.streetName}, {s.player.neighbourhood} · {seasonName} {year}
      </p>
    </section>
  );
}
