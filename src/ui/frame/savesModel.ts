/** Save-list helpers for the Saves screen (B-S-02): read the few fields a player needs without trusting old files. */
export interface SaveSummary {
  id: string;
  modified: number;
  mode: 'ironman' | 'free';
  name?: string;
  age?: number;
  ended: boolean;
}

export function describeSave(id: string, modified: number, json: string | null): SaveSummary {
  const base: SaveSummary = { id, modified, mode: 'free', ended: false };
  if (!json) return base;
  try {
    const raw = JSON.parse(json) as { mode?: string; ended?: boolean; day?: number; player?: { firstName?: string; surname?: string; birthDay?: number } };
    const age = raw.player?.birthDay !== undefined && raw.day !== undefined ? Math.max(0, Math.floor((raw.day - raw.player.birthDay) / 365.25)) : undefined;
    const name = raw.player?.firstName ? `${raw.player.firstName}${raw.player.surname ? ` ${raw.player.surname}` : ''}` : undefined;
    return {
      ...base,
      mode: raw.mode === 'ironman' ? 'ironman' : 'free',
      name,
      age,
      ended: raw.ended === true,
    };
  } catch {
    return base;
  }
}

export function sortSaves<T extends { modified: number }>(saves: readonly T[]): T[] {
  return [...saves].sort((a, b) => b.modified - a.modified);
}
