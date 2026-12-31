/** Who gets the rows, in matches of two to eight. Used for matches on this device and on the server alike. */
import { WIDTH } from './pieces';
import { roll } from './rng';
import type { Rows } from './types';

export const MOST_PLAYERS = 8;

export interface Standing {
  alive: boolean;
  /** Rows this player was sent so far. */
  received: number;
  /** Who this player wants to send rows to, or null to let the game share them out. */
  target: number | null;
}

/**
 * The player who gets what `from` sends: the one they picked, as long as that one is still in. Otherwise whoever was sent the
 * least so far, so that nobody is ganged up on by chance; between equals, the next one round the table.
 */
export function targetOf(players: readonly Standing[], from: number): number | null {
  const { target } = players[from];
  if (target !== null && target !== from && players[target]?.alive) return target;
  let best: number | null = null;
  for (let n = 1; n < players.length; n++) {
    const at = (from + n) % players.length;
    if (players[at].alive && (best === null || players[at].received < players[best].received)) best = at;
  }
  return best;
}

/** All rows of one attack have their gap in the same column, so they can be cleared together again. */
export function makeRows(chance: number, rows: number): [chance: number, made: Rows] {
  const [next, hole] = roll(chance, WIDTH);
  return [next, { rows, hole }];
}
