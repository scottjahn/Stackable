/** The seven pieces, their turns, and the standard kicks: other places a piece tries when a turn does not fit. */
import type { Piece, Turn } from './types';

export const WIDTH = 10;
/** Rows that can be seen. As many again are hidden above them. */
export const HEIGHT = 20;
export const ROWS = 40;

/** As they appear, drawn from the top. */
const DRAWN = [
  ['....', '####', '....', '....'],
  ['#..', '###', '...'],
  ['..#', '###', '...'],
  ['##', '##'],
  ['.##', '##.', '...'],
  ['.#.', '###', '...'],
  ['##.', '.##', '...'],
];

type Cells = readonly (readonly [number, number])[];

/** The cells of every piece in every turn, from the lower left corner of its box. */
export const SHAPES: readonly (readonly Cells[])[] = DRAWN.map((rows) => {
  const size = rows.length;
  let cells = rows.flatMap((row, down) => [...row].flatMap((c, x): [number, number][] => (c === '#' ? [[x, size - 1 - down]] : [])));
  return [0, 1, 2, 3].map(() => {
    const now = cells;
    cells = cells.map(([x, y]) => [y, size - 1 - x]);
    return now;
  });
});

type Kicks = readonly (readonly [number, number])[];
/** By the turn it leaves, then clockwise and counterclockwise. */
const COMMON: readonly (readonly [Kicks, Kicks])[] = [
  [[[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]],
  [[[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]],
  [[[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]]],
  [[[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]]],
];
const LONG: readonly (readonly [Kicks, Kicks])[] = [
  [[[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]], [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]],
  [[[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]], [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]]],
  [[[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]], [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]]],
  [[[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]], [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]]],
];
const NONE: Kicks = [[0, 0]];

export const I = 0;
export const O = 3;
export const T = 5;
export const kicks = (piece: Piece, from: Turn, clockwise: boolean): Kicks => (piece === O ? NONE : (piece === I ? LONG : COMMON)[from][clockwise ? 0 : 1]);
/** Where a piece's box appears: in the middle, just above what can be seen. */
export const startX = (piece: Piece): number => (piece === O ? 4 : 3);
export const startY = (piece: Piece): number => (piece === I ? HEIGHT - 2 : piece === O ? HEIGHT : HEIGHT - 1);
