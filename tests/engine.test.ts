import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellsOf, COMMANDS, comingRows, LOCK, newGame, printOf, RISE_FROM, roll, rowsFor, SHAPES, step, targetOf, WARNING, WIDTH, type Command, type Game, type GameEvent, type Mode, type Piece, type Setup } from '../src/engine';

const setup = (part: Partial<Setup> = {}): Setup => ({ mode: 'marathon', attack: 'classic', seed: 7, level: 1, ...part });

/** A game with this stack, drawn from the top, and this piece falling. */
function scene(piece: Piece, rows: string[] = [], part: Partial<Setup> = {}): Game {
  const game = newGame(setup(part));
  rows.toReversed().forEach((row, y) => [...row].forEach((c, x) => (game.board[y * WIDTH + x] = c === '.' ? 0 : 1)));
  game.falling = { piece, turn: 0, x: piece === 3 ? 4 : 3, y: 18 };
  game.lowest = 18;
  return game;
}
const look = (game: Game, rows: number) => Array.from({ length: rows }, (_, n) => game.board.slice((rows - 1 - n) * WIDTH, (rows - n) * WIDTH).map((c) => (c ? '#' : '.')).join(''));
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.find((e) => e.type === type) as Extract<GameEvent, { type: T }> | undefined;
const I = 0, O = 3, T = 5;

function random(seed: number, mode: Mode, steps: number, watch: (game: Game, events: GameEvent[]) => void = () => {}): Game {
  const game = newGame(setup({ seed, mode, attack: 'modern' }));
  let chance = seed;
  for (let n = 0; n < steps && !game.over; n++) {
    const [next, at] = roll(chance, 60);
    chance = next;
    watch(game, step(game, at < COMMANDS.length ? [COMMANDS[at]] : at === 50 && mode === 'versus' && n % 7 === 0 ? [{ rows: 2, hole: n % 10 }] : []));
  }
  return game;
}

describe('pieces', () => {
  it('have four cells in every turn, and come back after four', () => {
    for (const turns of SHAPES) for (const cells of turns) expect(new Set(cells.map(String)).size).toBe(4);
    expect(SHAPES[I][1]).toEqual([[2, 3], [2, 2], [2, 1], [2, 0]]);
  });

  it('come in bags of seven, the same for the same seed', () => {
    const seen: Piece[] = [];
    const game = newGame(setup());
    for (let n = 0; n < 700; n++) {
      seen.push(game.falling!.piece);
      game.board.fill(0);
      step(game, ['hard']);
    }
    for (let n = 0; n < 700; n += 7) expect(seen.slice(n, n + 7).toSorted()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(newGame(setup()).next).toEqual(newGame(setup()).next);
    expect(newGame(setup({ seed: 8 })).next).not.toEqual(newGame(setup()).next);
  });

  it('stop at the walls', () => {
    const game = scene(O);
    step(game, Array<Command>(20).fill('left'));
    expect(Math.min(...cellsOf(game.falling!).map(([x]) => x))).toBe(0);
    step(game, Array<Command>(20).fill('right'));
    expect(Math.max(...cellsOf(game.falling!).map(([x]) => x))).toBe(9);
  });

  it('kick off a wall when they turn', () => {
    const game = scene(I);
    step(game, ['clockwise', ...Array<Command>(9).fill('left')]);
    expect(game.falling!.x).toBe(-2);
    step(game, ['clockwise']);
    expect(game.falling).toMatchObject({ turn: 2, x: 0 });
  });

  it('can be held once each', () => {
    const game = scene(I);
    const [next] = game.next;
    step(game, ['hold', 'hold']);
    expect(game).toMatchObject({ hold: I, held: true, falling: { piece: next } });
    step(game, ['hard']);
    step(game, ['hold']);
    expect(game.falling!.piece).toBe(I);
  });
});

describe('falling', () => {
  it('takes about a second a row at first, and soft drop is much faster', () => {
    const slow = scene(O);
    for (let n = 0; n < 61; n++) step(slow);
    expect(slow.falling!.y).toBe(17);
    const fast = scene(O);
    for (let n = 0; n < 30; n++) step(fast, n ? [] : ['softOn']);
    expect(fast.falling!.y).toBeLessThan(10);
    expect(fast.score).toBe(18 - fast.falling!.y);
  });

  it('locks half a second after landing, longer when moved, but not forever', () => {
    const still = scene(O);
    still.falling!.y = 0;
    let steps = 0;
    while (!still.pieces) { step(still); steps++; }
    expect(steps).toBe(LOCK + 1);
    const moving = scene(O);
    moving.falling!.y = moving.lowest = 0;
    let longer = 0;
    while (!moving.pieces) { step(moving, [longer % 2 ? 'left' : 'right']); longer++; }
    expect(longer).toBeGreaterThan(10);
    expect(longer).toBeLessThan(LOCK * 17);
  });
});

describe('clearing', () => {
  const well = Array<string>(4).fill('#########.');
  const dropIn: Command[] = ['clockwise', ...Array<Command>(6).fill('right'), 'hard'];

  it('takes out four lines at once', () => {
    const game = scene(I, ['#.........', ...well]);
    const events = step(game, dropIn);
    expect(of(events, 'clear')).toMatchObject({ lines: 4, points: 800, streak: false });
    expect(look(game, 2)).toEqual(['..........', '#.........']);
    expect(game.stacks).toBe(1);
  });

  it('gives half as much again for the second in a row, and more for an empty board', () => {
    const game = scene(I, well);
    game.streak = true;
    expect(of(step(game, dropIn), 'clear')).toMatchObject({ streak: true, empty: true, points: 1200 + 3200 });
  });

  it('knows a T-spin from a drop', () => {
    const game = scene(T, ['###.......', '##...#####', '###.######']);
    // Standing in the slot, and then turned under the edge.
    game.falling = { piece: T, turn: 1, x: 2, y: 0 };
    game.lowest = 0;
    const events = step(game, ['clockwise', 'hard']);
    expect(of(events, 'clear')).toMatchObject({ lines: 2, spin: 'full', points: 1200 });
    const plain = scene(T, ['###.######']);
    expect(of(step(plain, ['clockwise', 'clockwise', 'left', 'hard']), 'clear')?.spin ?? 'none').toBe('none');
  });

  it('gets faster every ten lines', () => {
    const game = scene(I, well);
    game.lines = 8;
    expect(of(step(game, dropIn), 'level')!.level).toBe(2);
  });

  it('ends a sprint at forty lines and an ultra after two minutes', () => {
    const sprint = scene(I, well, { mode: 'sprint' });
    sprint.lines = 36;
    step(sprint, dropIn);
    expect(sprint.over).toBe('done');
    const ultra = newGame(setup({ mode: 'ultra' }));
    while (!ultra.over) { ultra.board.fill(0); step(ultra); }
    expect(ultra).toMatchObject({ over: 'done', step: 7200 });
  });
});

describe('rows from others', () => {
  const well = Array<string>(4).fill('#########.');
  const dropIn: Command[] = ['clockwise', ...Array<Command>(6).fill('right'), 'hard'];

  it('are sent only by four lines at once in classic matches', () => {
    expect([1, 2, 3, 4].map((lines) => rowsFor('classic', lines, 'none', true, 5, true))).toEqual([0, 0, 0, 4]);
    expect([1, 2, 3, 4].map((lines) => rowsFor('modern', lines, 'none', false, 0, false))).toEqual([0, 1, 2, 4]);
    expect(rowsFor('modern', 2, 'full', true, 0, false)).toBe(5);
    expect(of(step(scene(I, well, { mode: 'versus' }), dropIn), 'attack')).toEqual({ type: 'attack', rows: 4 });
    expect(of(step(scene(I, well), dropIn), 'attack')).toBeUndefined();
  });

  it('wait a second, then come in when a piece locks', () => {
    const game = scene(O, [], { mode: 'versus' });
    step(game, [{ rows: 4, hole: 3 }]);
    step(game, ['hard']);
    expect(comingRows(game)).toBe(4);
    for (let n = 0; n < WARNING; n++) step(game);
    step(game, ['hard']);
    expect(comingRows(game)).toBe(0);
    expect(look(game, 4)).toEqual(Array(4).fill('###.######'));
  });

  it('are cancelled by four lines, and only what is left is sent on', () => {
    const game = scene(I, well, { mode: 'versus' });
    step(game, [{ rows: 1, hole: 0 }, { rows: 2, hole: 1 }]);
    const events = step(game, dropIn);
    expect(of(events, 'cancel')!.rows).toBe(3);
    expect(of(events, 'attack')!.rows).toBe(1);
    expect(game.pending).toEqual([]);
  });

  it('push a stack that is too high out of the top', () => {
    const game = scene(O, Array(18).fill('#.........'), { mode: 'versus' });
    for (let n = 0; n < 30 && !game.over; n++) {
      step(game, [{ rows: 8, hole: 9 }]);
      for (let k = 0; k < WARNING && !game.over; k++) step(game);
      step(game, ['hard']);
    }
    expect(game.over).toBe('out');
  });

  it('come by themselves in the end, so that every match ends', () => {
    const game = newGame(setup({ mode: 'versus' }));
    for (let n = 0; n <= RISE_FROM; n++) { game.board.fill(0); step(game); }
    expect(comingRows(game)).toBe(1);
  });

  it('go to whoever was picked, or to whoever got the least', () => {
    const player = (received: number, target: number | null = null, alive = true) => ({ received, target, alive });
    expect(targetOf([player(0), player(9)], 0)).toBe(1);
    expect(targetOf([player(0), player(4), player(0), player(0)], 0)).toBe(2);
    expect(targetOf([player(0, 1), player(4), player(0)], 0)).toBe(1);
    expect(targetOf([player(0, 1), player(4, null, false), player(5), player(0, null, false)], 0)).toBe(2);
    expect(targetOf([player(0), player(0, null, false)], 0)).toBeNull();
  });
});

describe('every game', () => {
  it('can be played again exactly, in whole numbers, from JSON at any moment', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const mode = (['marathon', 'versus', 'ultra', 'sprint'] as const)[seed % 4];
      const one = random(seed, mode, 9000, (game) => {
        if (game.step % 500 !== 0) return;
        expect(game.board.length).toBe(400);
        expect(Object.values(game).filter((v) => typeof v === 'number').every(Number.isSafeInteger)).toBe(true);
        // A row that is full would have been cleared.
        for (let y = 0; y < 40; y++) expect(game.board.slice(y * 10, y * 10 + 10).includes(0)).toBe(true);
      });
      expect(printOf(random(seed, mode, 9000))).toBe(printOf(one));
      const copy = JSON.parse(JSON.stringify(one)) as Game;
      expect(printOf(copy)).toBe(printOf(one));
    }
  });

  it('keeps clocks and chance out of the rules', () => {
    const folder = join(import.meta.dirname, '../src/engine');
    for (const name of readdirSync(folder)) {
      const text = readFileSync(join(folder, name), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(`${name} ${text.match(/Math\.random|Date|performance|window|document|from '\.\.\//)?.[0] ?? 'clean'}`).toBe(`${name} clean`);
    }
  });
});
