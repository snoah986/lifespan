import { CRIME } from './crime';
import { FOOTBALL } from './football';
import { OWNER } from './owner';
import { PERFORMER } from './performer';
import { ROYAL } from './royal';
import { SPORT } from './sport';
import { SPY } from './spy';
import type { Seat, SeatId } from './types';

export const SEATS: Record<SeatId, Seat> = { football: FOOTBALL, sport: SPORT, spy: SPY, performer: PERFORMER, crime: CRIME, royal: ROYAL, business: OWNER };
