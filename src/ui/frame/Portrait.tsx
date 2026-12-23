/**
 * A person's face. Phase 3 of the redesign draws procedural, ageing portraits (src/render/portrait); until then every
 * call site already goes through this component, which shows a monogram in the person's family colour.
 */
import type { Sex } from '../../engine/state';
import { portraitSvg } from '../../render/portrait';

export interface PortraitSubject {
  id: string;
  firstName: string;
  surname: string;
  sex: Sex;
  /** Age in whole years at the moment shown. */
  age: number;
  /** Calendar year shown (clothes and hair follow the era). */
  year: number;
  /** Shared by a family so relatives resemble each other. */
  familyKey?: string;
  dead?: boolean;
  looks?: { ink?: readonly string[]; dyed?: string; pierced?: boolean };
}

export function Portrait({ who, size = 64, className, onClick, ring }: { who: PortraitSubject; size?: number; className?: string; onClick?: () => void; ring?: string }) {
  const svg = portraitSvg(who);
  const style = { width: size, height: size, ...(ring ? { ['--ring' as string]: ring } : {}) };
  const body = <span className="portrait-img" dangerouslySetInnerHTML={{ __html: svg }} />;
  const label = `${who.firstName} ${who.surname}${who.dead ? ' (died)' : ''}, ${who.age}`;
  return onClick ? (
    <button type="button" data-nav className={`portrait ${who.dead ? 'portrait-dead' : ''} ${className ?? ''}`} style={style} onClick={onClick} aria-label={label} title={label}>
      {body}
    </button>
  ) : (
    <span className={`portrait ${who.dead ? 'portrait-dead' : ''} ${className ?? ''}`} style={style} role="img" aria-label={label} title={label}>
      {body}
    </span>
  );
}
