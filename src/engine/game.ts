/** What happens in a game, step by step. A game is changed in place by `step` and by nothing else. */
import { COMBO_POINTS, EMPTY_POINTS, FALL, LINE_POINTS, LOCK, MOST_ROWS, RESETS, RISE_FROM, ROW, rowsFor, riseEvery, SOFT, SPIN_POINTS, SPRINT_LINES, TOP_LEVEL, ULTRA_STEPS, VERSUS_LEVEL, WARNING } from './numbers';
import { HEIGHT, kicks, ROWS, SHAPES, startX, startY, T, WIDTH } from './pieces';
import { branch, roll } from './rng';
import type { Falling, Game, GameEvent, Input, Piece, Setup, Spin, Turn } from './types';

const SHOWN = 5;

export function newGame(setup: Setup): Game {
  const game: Game = {
    setup: { ...setup }, step: 0, board: new Array<number>(WIDTH * ROWS).fill(0), falling: null, next: [], hold: null, held: false, fall: 0, soft: false,
    resting: 0, resets: 0, lowest: 0, kick: -1, score: 0, lines: 0, level: Math.min(TOP_LEVEL, Math.max(1, setup.level)), combo: -1, streak: false,
    pending: [], sent: 0, pieces: 0, stacks: 0, bagChance: branch(setup.seed, 1), riseChance: branch(setup.seed, 2), over: null,
  };
  fillNext(game);
  appear(game, game.next.shift()!, []);
  return game;
}

/** Always more than are shown. Each shuffled bag has every piece once. */
function fillNext(game: Game): void {
  while (game.next.length <= SHOWN + 1) {
    const bag: Piece[] = [0, 1, 2, 3, 4, 5, 6];
    for (let n = bag.length - 1; n > 0; n--) {
      const [chance, at] = roll(game.bagChance, n + 1);
      game.bagChance = chance;
      [bag[n], bag[at]] = [bag[at], bag[n]];
    }
    game.next.push(...bag);
  }
}

/** The places a piece takes, as columns and rows. */
export const cellsOf = ({ piece, turn, x, y }: Falling): [number, number][] => SHAPES[piece][turn].map(([cx, cy]) => [x + cx, y + cy]);

export function fits(board: readonly number[], { piece, turn, x, y }: Falling): boolean {
  for (const [cx, cy] of SHAPES[piece][turn]) {
    const column = x + cx;
    const row = y + cy;
    if (column < 0 || column >= WIDTH || row < 0 || row >= ROWS || board[row * WIDTH + column]) return false;
  }
  return true;
}

/** Rows a piece can still fall. */
export function drop(board: readonly number[], falling: Falling): number {
  let rows = 0;
  while (fits(board, { ...falling, y: falling.y - rows - 1 })) rows++;
  return rows;
}

function end(game: Game, how: 'out' | 'done', events: GameEvent[]): void {
  game.over = how;
  events.push({ type: 'over', how });
}

function appear(game: Game, piece: Piece, events: GameEvent[]): void {
  const falling: Falling = { piece, turn: 0, x: startX(piece), y: startY(piece) };
  Object.assign(game, { falling, fall: 0, resting: 0, resets: 0, kick: -1 });
  if (!fits(game.board, falling)) {
    // One row higher may still be free, right at the top.
    falling.y++;
    if (!fits(game.board, falling)) {
      game.falling = null;
      return end(game, 'out', events);
    }
  }
  game.lowest = falling.y;
}

/** A move or turn that worked. Lying pieces get their time again, but not forever. */
function moved(game: Game): void {
  if (game.resting > 0 && game.resets < RESETS) {
    game.resting = 0;
    game.resets++;
  }
}

function shift(game: Game, by: number, events: GameEvent[]): void {
  const to = { ...game.falling!, x: game.falling!.x + by };
  if (!fits(game.board, to)) return;
  game.falling = to;
  game.kick = -1;
  moved(game);
  events.push({ type: 'move' });
}

function turn(game: Game, clockwise: boolean, events: GameEvent[]): void {
  const from = game.falling!;
  const next = ((from.turn + (clockwise ? 1 : 3)) % 4) as Turn;
  const tries = kicks(from.piece, from.turn, clockwise);
  for (let n = 0; n < tries.length; n++) {
    const to = { ...from, turn: next, x: from.x + tries[n][0], y: from.y + tries[n][1] };
    if (!fits(game.board, to)) continue;
    game.falling = to;
    game.kick = n;
    moved(game);
    events.push({ type: 'turn' });
    return;
  }
}

function hold(game: Game, events: GameEvent[]): void {
  if (game.held) return;
  const before = game.hold;
  game.hold = game.falling!.piece;
  events.push({ type: 'hold' });
  appear(game, before ?? game.next.shift()!, events);
  fillNext(game);
  game.held = true;
}

/** Three of the four corners around the middle of a T that turned into place. With only one in front it is a mini. */
function spinOf(game: Game): Spin {
  const { piece, turn, x, y } = game.falling!;
  if (piece !== T || game.kick < 0) return 'none';
  const filled = (cx: number, cy: number) => cx < 0 || cx >= WIDTH || cy < 0 || game.board[cy * WIDTH + cx] > 0;
  // Clockwise from the upper left, so the two in front of the T are the one with the number of its turn and the next.
  const corners = [filled(x, y + 2), filled(x + 2, y + 2), filled(x + 2, y), filled(x, y)];
  if (corners.filter(Boolean).length < 3) return 'none';
  return (corners[turn] && corners[(turn + 1) % 4]) || game.kick === 4 ? 'full' : 'mini';
}

function lock(game: Game, events: GameEvent[]): void {
  const { board } = game;
  const falling = game.falling!;
  const spin = spinOf(game);
  const cells = cellsOf(falling);
  for (const [x, y] of cells) board[y * WIDTH + x] = falling.piece + 1;
  game.falling = null;
  game.pieces++;
  events.push({ type: 'lock', cells, piece: falling.piece });
  const full = [...new Set(cells.map(([, y]) => y))].filter((y) => !board.slice(y * WIDTH, (y + 1) * WIDTH).includes(0)).sort((a, b) => a - b);
  if (!full.length && cells.every(([, y]) => y >= HEIGHT)) return end(game, 'out', events);
  score(game, full, spin, events);
  if (!full.length) takeIn(game, events);
  if (game.over) return;
  game.held = false;
  appear(game, game.next.shift()!, events);
  fillNext(game);
}

function score(game: Game, full: number[], spin: Spin, events: GameEvent[]): void {
  const lines = full.length;
  if (!lines) {
    game.combo = -1;
    if (spin !== 'none') {
      const points = SPIN_POINTS[spin][0] * game.level;
      game.score += points;
      events.push({ type: 'clear', rows: [], cells: [], lines: 0, spin, streak: false, combo: 0, empty: false, points });
    }
    return;
  }
  const cells = full.map((y) => game.board.slice(y * WIDTH, (y + 1) * WIDTH));
  for (const y of [...full].reverse()) game.board.splice(y * WIDTH, WIDTH);
  for (let n = 0; n < lines * WIDTH; n++) game.board.push(0);

  game.combo++;
  const hard = lines === 4 || spin !== 'none';
  const again = hard && game.streak;
  const empty = game.board.every((cell) => !cell);
  let points = spin === 'none' ? LINE_POINTS[lines] : SPIN_POINTS[spin][lines];
  if (again) points = (points * 3) / 2;
  points += COMBO_POINTS * game.combo;
  if (empty) points += again && lines === 4 ? 3200 : EMPTY_POINTS[lines];
  points *= game.level;
  game.score += points;
  game.lines += lines;
  if (lines === 4) game.stacks++;
  events.push({ type: 'clear', rows: full, cells, lines, spin, streak: again, combo: game.combo, empty, points });

  if (game.setup.mode === 'versus') {
    let rows = rowsFor(game.setup.attack, lines, spin, again, game.combo, empty);
    // Rows on their way here go first.
    let cancelled = 0;
    while (rows > 0 && game.pending.length) {
      const first = game.pending[0];
      const some = Math.min(rows, first.rows);
      rows -= some;
      cancelled += some;
      first.rows -= some;
      if (!first.rows) game.pending.shift();
    }
    if (cancelled) events.push({ type: 'cancel', rows: cancelled });
    if (rows) {
      game.sent += rows;
      events.push({ type: 'attack', rows });
    }
  }
  game.streak = hard;
  if (game.setup.mode === 'marathon' || game.setup.mode === 'ultra') {
    const level = Math.min(TOP_LEVEL, Math.max(game.level, Math.floor(game.lines / 10) + 1));
    if (level > game.level) events.push({ type: 'level', level });
    game.level = level;
  }
  if (game.setup.mode === 'sprint' && game.lines >= SPRINT_LINES) end(game, 'done', events);
}

/** Rows that have waited long enough push up from below. */
function takeIn(game: Game, events: GameEvent[]): void {
  let room = MOST_ROWS;
  let came = 0;
  while (room > 0 && game.pending.length && game.pending[0].from <= game.step) {
    const first = game.pending[0];
    const some = Math.min(room, first.rows);
    for (let n = 0; n < some; n++) {
      const row = new Array<number>(WIDTH).fill(8);
      row[first.hole] = 0;
      game.board.unshift(...row);
    }
    room -= some;
    came += some;
    first.rows -= some;
    if (!first.rows) game.pending.shift();
  }
  if (!came) return;
  events.push({ type: 'rise', rows: came });
  const lost = game.board.splice(WIDTH * ROWS);
  if (lost.some(Boolean)) end(game, 'out', events);
}

function hardDrop(game: Game, events: GameEvent[]): void {
  const falling = game.falling!;
  const rows = drop(game.board, falling);
  events.push({ type: 'drop', cells: cellsOf(falling), rows });
  if (rows) game.kick = -1;
  game.falling = { ...falling, y: falling.y - rows };
  game.score += rows * 2;
  lock(game, events);
}

function gravity(game: Game, events: GameEvent[]): void {
  const speed = FALL[game.level - 1];
  game.fall += game.soft ? Math.min(ROW * HEIGHT, Math.max(speed * SOFT, ROW / 3)) | 0 : speed;
  while (game.fall >= ROW) {
    game.fall -= ROW;
    const below = { ...game.falling!, y: game.falling!.y - 1 };
    if (!fits(game.board, below)) {
      game.fall = 0;
      break;
    }
    game.falling = below;
    game.kick = -1;
    if (game.soft) game.score++;
    if (below.y < game.lowest) {
      game.lowest = below.y;
      game.resets = 0;
      game.resting = 0;
    }
  }
  if (fits(game.board, { ...game.falling!, y: game.falling!.y - 1 })) {
    game.resting = 0;
    return;
  }
  if (game.resting === 0 && game.resets === 0) events.push({ type: 'land' });
  game.resting++;
  if (game.resting > LOCK || game.resets >= RESETS) lock(game, events);
}

/** Plays one step: first what the player does and is sent, in that order, then what falls. */
export function step(game: Game, inputs: readonly Input[] = []): GameEvent[] {
  const events: GameEvent[] = [];
  if (game.over) return events;
  const { mode, seed: _, level } = game.setup;
  for (const input of inputs) {
    if (typeof input === 'object') {
      receive(game, input.rows, input.hole);
      events.push({ type: 'coming', rows: input.rows });
    } else if (input === 'softOn' || input === 'softOff') game.soft = input === 'softOn';
    else if (input === 'left' || input === 'right') shift(game, input === 'left' ? -1 : 1, events);
    else if (input === 'clockwise' || input === 'counter') turn(game, input === 'clockwise', events);
    else if (input === 'hold') hold(game, events);
    else hardDrop(game, events);
    if (game.over) return events;
  }
  game.step++;
  gravity(game, events);
  if (game.over) return events;
  if (mode === 'ultra' && game.step >= ULTRA_STEPS) end(game, 'done', events);
  if (mode === 'versus') {
    const now = Math.min(TOP_LEVEL, level + Math.floor(game.step / VERSUS_LEVEL));
    if (now > game.level) {
      game.level = now;
      events.push({ type: 'level', level: now });
    }
    if (game.step >= RISE_FROM && (game.step - RISE_FROM) % riseEvery(game.step) === 0) {
      const [chance, hole] = roll(game.riseChance, WIDTH);
      game.riseChance = chance;
      receive(game, 1, hole);
      events.push({ type: 'coming', rows: 1 });
    }
  }
  return events;
}

/** Rows are on their way. They come in after a warning, when a piece locks without clearing a line. */
function receive(game: Game, rows: number, hole: number): void {
  game.pending.push({ rows, hole, from: game.step + WARNING });
}

export const comingRows = (game: Game): number => game.pending.reduce((sum, { rows }) => sum + rows, 0);

/** A fingerprint of a game, to find out whether two devices still agree. */
export function printOf(game: Game): number {
  const text = JSON.stringify(game);
  let print = 0x811c9dc5;
  for (let n = 0; n < text.length; n++) print = Math.imul(print ^ text.charCodeAt(n), 0x01000193);
  return print >>> 0;
}
