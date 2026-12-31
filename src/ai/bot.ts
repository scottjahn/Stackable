/**
 * The computer player. For every piece it tries each place the piece can be dropped into, with and without hold, and takes
 * the one that leaves the best stack. It counts steps, never time, so it plays the same everywhere.
 */
import { cellsOf, drop, fits, HEIGHT, O, roll, startX, startY, WIDTH, type Command, type Falling, type Game, type Piece, type Turn } from '../engine';
import type { BotLevel } from '../game/saves';

interface Skill {
  /** Steps from a piece appearing to its drop, about. */
  pace: number;
  /** Of 100 pieces, how many go to a place that is not the best. */
  slips: number;
  /** Looks at the next piece too. */
  ahead: boolean;
  /** How much it wants four lines at once: the points for them, and for keeping the right column free. */
  patience: number;
}
export const SKILLS: Record<BotLevel, Skill> = {
  easy: { pace: 95, slips: 14, ahead: false, patience: 0.6 },
  normal: { pace: 66, slips: 4, ahead: false, patience: 1 },
  hard: { pace: 30, slips: 0, ahead: true, patience: 1 },
};

export interface Placement {
  hold: boolean;
  turn: Turn;
  x: number;
  value: number;
}

/** The board after a piece has landed, and the lines that cleared. */
function land(board: readonly number[], falling: Falling): [number[], number] {
  const next = board.slice();
  const cells = cellsOf(falling);
  for (const [x, y] of cells) next[y * WIDTH + x] = 1;
  let lines = 0;
  for (const y of [...new Set(cells.map(([, row]) => row))].sort((a, b) => b - a)) {
    let full = true;
    for (let x = 0; x < WIDTH; x++) if (!next[y * WIDTH + x]) full = false;
    if (!full) continue;
    next.splice(y * WIDTH, WIDTH);
    for (let n = 0; n < WIDTH; n++) next.push(0);
    lines++;
  }
  return [next, lines];
}

/** How good a stack is. Only its shape counts. */
export function judge(board: readonly number[], patience: number): number {
  const heights: number[] = [];
  let holes = 0;
  let buried = 0;
  for (let x = 0; x < WIDTH; x++) {
    let top = HEIGHT + 4;
    while (top > 0 && !board[(top - 1) * WIDTH + x]) top--;
    heights.push(top);
    for (let y = top - 1, over = 0; y >= 0; y--) {
      if (board[y * WIDTH + x]) over++;
      else {
        holes++;
        buried += Math.min(4, over);
      }
    }
  }
  const highest = Math.max(...heights);
  // Low down there is time to wait for four lines. High up everything has to go.
  const calm = highest <= 11 && patience > 0;
  const last = calm ? WIDTH - 1 : WIDTH;
  let steps = 0;
  let wells = 0;
  for (let x = 0; x < last; x++) {
    if (x + 1 < last) steps += Math.abs(heights[x] - heights[x + 1]);
    const beside = Math.min(x ? heights[x - 1] : 99, x + 1 < last ? heights[x + 1] : 99);
    if (beside - heights[x] >= 3 && beside < 99) wells += beside - heights[x] - 2;
  }
  const sum = heights.reduce((a, b) => a + b, 0);
  return -holes * 9 - buried * 1.2 - steps * 1.1 - wells * 4 - sum * 0.25 - Math.max(0, highest - 11) ** 2 * 1.6 - (calm ? heights[WIDTH - 1] * 4 * patience : 0);
}

/** What clearing lines is worth. Fewer than four are a waste while the stack is low and clean. */
function worth(lines: number, board: readonly number[], patience: number): number {
  if (!lines) return 0;
  if (lines === 4) return 45 * patience + 10;
  const high = board.slice(11 * WIDTH, 24 * WIDTH).some(Boolean);
  return high ? lines * 7 : lines * (4 - 9 * patience);
}

/** Every place a piece can be dropped into, straight down from where it appears. */
function places(board: readonly number[], piece: Piece): Falling[] {
  const found: Falling[] = [];
  for (const turn of (piece === O ? [0] : [0, 1, 2, 3]) as Turn[]) {
    const start: Falling = { piece, turn, x: startX(piece), y: startY(piece) - 1 };
    if (!fits(board, start) && !fits(board, { ...start, y: ++start.y })) continue;
    for (const by of [-1, 1]) {
      for (let x = by < 0 ? start.x : start.x + 1; fits(board, { ...start, x }); x += by) {
        const there = { ...start, x };
        found.push({ ...there, y: there.y - drop(board, there) });
      }
    }
  }
  return found;
}

export function bestPlaces(game: Game, ahead: boolean, patience: number): Placement[] {
  const { board, falling, next } = game;
  if (!falling) return [];
  const options: [boolean, Piece, Piece][] = [[false, falling.piece, next[0]]];
  if (!game.held) options.push([true, game.hold ?? next[0], game.hold === null ? next[1] : next[0]]);
  const found = options.flatMap(([hold, piece, then]) =>
    places(board, piece).map((place) => {
      const [after, lines] = land(board, place);
      return { hold, turn: place.turn, x: place.x, after, then, value: judge(after, patience) + worth(lines, board, patience) };
    }),
  );
  found.sort((a, b) => b.value - a.value);
  if (ahead) {
    // Only the most promising ones are worth a second look.
    const few = found.slice(0, 8);
    for (const place of few) {
      let best = -1e6;
      for (const second of places(place.after, place.then)) {
        const [after, lines] = land(place.after, second);
        best = Math.max(best, judge(after, patience) + worth(lines, place.after, patience));
      }
      place.value = place.value * 0.3 + best;
    }
    return few.sort((a, b) => b.value - a.value);
  }
  return found;
}

export class Bot {
  private readonly skill: Skill;
  /** The piece it is busy with, counted from the start of the game. */
  private busy = -1;
  private plan: Command[] = [];
  private wait = 0;
  private every = 1;

  constructor(level: BotLevel, private chance: number) {
    this.skill = SKILLS[level];
  }

  private roll(below: number): number {
    const [chance, value] = roll(this.chance, below);
    this.chance = chance;
    return value;
  }

  take(game: Game): Command[] {
    if (!game.falling) return [];
    if (this.busy !== game.pieces) {
      this.busy = game.pieces;
      this.think(game);
    }
    if (this.wait-- > 0 || !this.plan.length) return [];
    this.wait = this.every;
    return [this.plan.shift()!];
  }

  private think(game: Game): void {
    const { pace, slips, ahead, patience } = this.skill;
    const found = bestPlaces(game, ahead, patience);
    const pick = found[this.roll(100) < slips ? this.roll(Math.min(6, found.length || 1)) : 0];
    this.plan = [];
    if (pick) {
      if (pick.hold) this.plan.push('hold');
      const piece = pick.hold ? (game.hold ?? game.next[0]) : game.falling!.piece;
      this.plan.push(...(pick.turn === 3 ? (['counter'] as const) : Array<Command>(pick.turn).fill('clockwise')));
      const by = pick.x - startX(piece);
      this.plan.push(...Array<Command>(Math.abs(by)).fill(by < 0 ? 'left' : 'right'));
    }
    this.plan.push('hard');
    // Thinks first, then moves at an even pace. Later in a match everything goes faster, so it hurries too.
    const time = Math.max(12, Math.round((pace * (85 + this.roll(31))) / 100) - game.level);
    this.every = Math.max(0, Math.min(6, Math.floor((time * 0.6) / this.plan.length) - 1));
    this.wait = Math.max(0, time - this.plan.length * (this.every + 1));
  }
}
