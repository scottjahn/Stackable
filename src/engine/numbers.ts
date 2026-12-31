/** The numbers of the rules. Whole numbers only: they have to come out the same on every device. */
import type { Attack, Spin } from './types';

export const SECOND = 60;
/** One row, in the units a piece falls in. */
export const ROW = 65536;
export const TOP_LEVEL = 20;
/** How far a piece falls in a step on levels 1 to 20: the usual (0.8 - (level - 1) * 0.007) ^ (level - 1) seconds a row. */
export const FALL = [1092, 1377, 1768, 2311, 3075, 4169, 5759, 8107, 11635, 17026, 25413, 38706, 60180, 95478, 154712, 256401, 435000, 755000, 1340000, 2700000];
export const SOFT = 20;
/** Steps a piece may lie before it locks, and how often a move starts that again. */
export const LOCK = 30;
export const RESETS = 15;

export const SPRINT_LINES = 40;
export const ULTRA_STEPS = 120 * SECOND;

/** Versus games get a level faster this often. */
export const VERSUS_LEVEL = 30 * SECOND;
/** Rows that were sent wait at least this long, and no more than so many come in at once. */
export const WARNING = 60;
export const MOST_ROWS = 8;
/** From this step on the floor rises for everyone, faster and faster, so that every match ends. */
export const RISE_FROM = 8 * 60 * SECOND;
export const riseEvery = (step: number): number => Math.max(60, 600 - 60 * Math.floor((step - RISE_FROM) / (30 * SECOND)));

export const LINE_POINTS = [0, 100, 300, 500, 800];
export const SPIN_POINTS: Record<Exclude<Spin, 'none'>, number[]> = { mini: [100, 200, 400], full: [400, 800, 1200, 1600] };
export const COMBO_POINTS = 50;
export const EMPTY_POINTS = [0, 800, 1200, 1800, 2000];

const COMBO_ROWS = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];

/** Rows that a clear sends. */
export function rowsFor(attack: Attack, lines: number, spin: Spin, again: boolean, combo: number, empty: boolean): number {
  if (attack === 'classic') return lines === 4 ? 4 : 0;
  const plain = spin === 'full' ? [0, 2, 4, 6][lines] : spin === 'mini' ? lines - 1 : [0, 0, 1, 2, 4][lines];
  return plain + (again ? 1 : 0) + COMBO_ROWS[Math.min(combo, COMBO_ROWS.length - 1)] + (empty ? 10 : 0);
}
