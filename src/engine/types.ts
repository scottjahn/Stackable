/** All shapes of the rules. A game is plain JSON, so it can be sent, compared and kept as it is. */

/** I, J, L, O, S, T, Z are 0 to 6. */
export type Piece = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** 0 as it appears, then one more for every quarter turn clockwise. */
export type Turn = 0 | 1 | 2 | 3;

/** What a player can do in a step. Holding a key down is worked out by the device, which sends one of these for each move. */
export const COMMANDS = ['left', 'right', 'clockwise', 'counter', 'hold', 'hard', 'softOn', 'softOff'] as const;
export type Command = (typeof COMMANDS)[number];

/** Rows on their way to a player, as whoever keeps the match sends them. */
export interface Rows {
  rows: number;
  /** The column of the gap. */
  hole: number;
}
export type Input = Command | Rows;

export type Mode = 'marathon' | 'sprint' | 'ultra' | 'versus';
/** What sends rows in a versus game: only four lines at once, or also smaller clears, spins and combos. */
export type Attack = 'classic' | 'modern';

export interface Setup {
  mode: Mode;
  attack: Attack;
  seed: number;
  /** The first level. */
  level: number;
}

export interface Falling {
  piece: Piece;
  turn: Turn;
  /** The lower left corner of the box the piece turns in. Rows count up from the floor. */
  x: number;
  y: number;
}

export interface Pending extends Rows {
  /** The first step in which they may come in. */
  from: number;
}

export interface Game {
  setup: Setup;
  /** Steps played, 60 to a second. */
  step: number;
  /** Row by row from the floor: 0 empty, 1 to 7 a piece, 8 a row that was sent. */
  board: number[];
  falling: Falling | null;
  next: Piece[];
  hold: Piece | null;
  /** Hold was used for this piece. */
  held: boolean;
  /** How far the piece has fallen towards the next row, in 65536ths. */
  fall: number;
  soft: boolean;
  /** Steps the piece has been lying on something. */
  resting: number;
  /** Moves that started the wait again since the piece was last lower than ever. */
  resets: number;
  lowest: number;
  /** The last thing the piece did was turn, and which kick it took; otherwise -1. */
  kick: number;
  score: number;
  lines: number;
  level: number;
  /** Clears in a row, -1 for none. */
  combo: number;
  /** The last clear was four lines or a spin. */
  streak: boolean;
  pending: Pending[];
  /** Rows sent, after cancelling. */
  sent: number;
  pieces: number;
  /** Clears of four lines. */
  stacks: number;
  bagChance: number;
  riseChance: number;
  over: null | 'out' | 'done';
}

export type Spin = 'none' | 'mini' | 'full';

/** What happened in a step, for sounds, effects and whoever keeps the match. */
export type GameEvent =
  | { type: 'move' | 'turn' | 'hold' | 'land' }
  | { type: 'drop'; cells: [number, number][]; rows: number }
  | { type: 'lock'; cells: [number, number][]; piece: Piece }
  | { type: 'clear'; rows: number[]; cells: number[][]; lines: number; spin: Spin; streak: boolean; combo: number; empty: boolean; points: number }
  | { type: 'level'; level: number }
  /** Rows on their way that a clear took away. */
  | { type: 'cancel'; rows: number }
  /** Rows for somebody else. Whoever keeps the match decides for whom. */
  | { type: 'attack'; rows: number }
  | { type: 'coming'; rows: number }
  /** Rows that pushed the stack up. */
  | { type: 'rise'; rows: number }
  | { type: 'over'; how: 'out' | 'done' };
