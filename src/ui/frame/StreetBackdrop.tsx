/**
 * The living street as a full-bleed backdrop: behind the feed, behind a cinematic decision, behind the babies at the
 * end of the descent. Wraps the canvas street renderer (src/render/streetView) on a private cosmetic stream.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Day } from '../../engine/calendar';
import { createRng } from '../../engine/rng';
import type { StreetViewHandle } from '../../contracts/render';
import type { SocialClass } from '../../data/london';
import type { City } from '../../world/historyTypes';
import { streetPropsFor } from '../streetView';

export interface StreetBackdropProps {
  seed: string;
  day: Day;
  socialClass: SocialClass;
  neighbourhood: string;
  happiness: number;
  health: number;
  city: City;
  className?: string;
}

export function StreetBackdrop({ seed, day, socialClass, neighbourhood, happiness, health, city, className }: StreetBackdropProps) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<StreetViewHandle | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const props = useMemo(
    () => streetPropsFor({ seed, day, socialClass, neighbourhood, happiness, health, city }),
    // Rebuild only when the month, place or mood bracket changes: the renderer redraws its static art on update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed, Math.floor(day / 30), neighbourhood, city, socialClass, Math.round(happiness / 10), Math.round(health / 10)],
  );

  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!el || typeof window === 'undefined') return;
    void import('../../render/streetView')
      .then(({ default: renderer }) => {
        if (!live || !el) return;
        handle.current = renderer.mount(el, props, { rng: createRng(seed, 'stage_scene') });
      })
      .catch((error: unknown) => {
        console.warn('street view unavailable', error);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      handle.current?.destroy();
      handle.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  useEffect(() => {
    try {
      handle.current?.update(props);
    } catch (error) {
      console.warn('street view update failed', error);
    }
  }, [props]);

  return (
    <div className={`street-backdrop ${className ?? ''}`} aria-hidden>
      <div className="street-backdrop-canvas" ref={host} />
      {failed && <div className="street-backdrop-fallback" />}
      <div className="street-backdrop-shade" />
    </div>
  );
}
