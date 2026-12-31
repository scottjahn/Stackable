/** Draws a board, a waiting piece, and the effects over the player's own board. Reads the game and never changes it. */
import { cellsOf, comingRows, drop, HEIGHT, I, O, SHAPES, WIDTH, type Game, type GameEvent, type Piece } from '../engine';

/** Empty, I J L O S T Z, and a row that was sent: main colour, light edge, dark edge. */
const COLOURS: [string, string, string][] = [
  ['', '', ''],
  ['#2fc6e6', '#8beaf9', '#1688a8'], ['#4a6ff0', '#93acff', '#2b45b4'], ['#f28c28', '#ffc07a', '#b45a0c'], ['#f2c62e', '#ffe98a', '#b48a0a'],
  ['#4cc65a', '#98eb9f', '#23873a'], ['#a95be8', '#d6a5ff', '#7030ac'], ['#e8485a', '#ff9aa3', '#a82036'], ['#6d7285', '#9aa0b5', '#474b5c'],
];

export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const sharp = Math.min(3, window.devicePixelRatio || 1);
  const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)];
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.clearRect(0, 0, width, height);
  return c;
}

function block(c: CanvasRenderingContext2D, x: number, y: number, size: number, colour: number): void {
  const [main, light, dark] = COLOURS[colour];
  if (size < 8) {
    c.fillStyle = main;
    c.fillRect(x, y, size - 0.4, size - 0.4);
    return;
  }
  const edge = Math.max(1.5, size * 0.12);
  c.fillStyle = dark;
  c.beginPath();
  c.roundRect(x + 0.5, y + 0.5, size - 1, size - 1, size * 0.16);
  c.fill();
  c.fillStyle = light;
  c.beginPath();
  c.roundRect(x + 0.5, y + 0.5, size - 1, size - 1 - edge, size * 0.16);
  c.fill();
  c.fillStyle = main;
  c.beginPath();
  c.roundRect(x + 0.5 + edge * 0.7, y + 0.5 + edge, size - 1 - edge * 1.4, size - 1 - edge * 2, size * 0.1);
  c.fill();
}

export interface Look {
  cell: number;
  ghost?: boolean;
  /** Grey: this player is out. */
  out?: boolean;
  grid?: boolean;
}

/** The board with its lower left corner at 0, HEIGHT * cell. */
export function drawBoard(c: CanvasRenderingContext2D, game: Game, { cell, ghost, out, grid }: Look): void {
  const row = (y: number) => (HEIGHT - 1 - y) * cell;
  c.fillStyle = '#12101f';
  c.fillRect(0, 0, WIDTH * cell, HEIGHT * cell);
  if (grid) {
    c.fillStyle = '#1b1830';
    for (let y = 0; y < HEIGHT; y++) for (let x = y % 2; x < WIDTH; x += 2) c.fillRect(x * cell, y * cell, cell, cell);
  }
  c.save();
  c.beginPath();
  c.rect(0, 0, WIDTH * cell, HEIGHT * cell);
  c.clip();
  if (out) c.globalAlpha = 0.35;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const colour = game.board[y * WIDTH + x];
      if (colour) block(c, x * cell, row(y), cell, out ? 8 : colour);
    }
  }
  const { falling } = game;
  if (falling) {
    const cells = cellsOf(falling);
    if (ghost) {
      const down = drop(game.board, falling);
      c.strokeStyle = COLOURS[falling.piece + 1][0];
      c.lineWidth = Math.max(1, cell * 0.07);
      c.globalAlpha = 0.7;
      if (down) for (const [x, y] of cells) c.strokeRect(x * cell + cell * 0.12, row(y - down) + cell * 0.12, cell * 0.76, cell * 0.76);
      c.globalAlpha = 1;
    }
    for (const [x, y] of cells) block(c, x * cell, row(y), cell, falling.piece + 1);
  }
  c.restore();
}

/** A bar as high as the rows on their way. What may come in with the next piece is brighter. */
export function drawMeter(c: CanvasRenderingContext2D, game: Game, x: number, width: number, cell: number): void {
  c.fillStyle = '#12101f';
  c.fillRect(x, 0, width, HEIGHT * cell);
  let up = 0;
  for (const { rows, from } of game.pending) {
    c.fillStyle = from <= game.step ? '#ff4d5e' : '#f2a62e';
    const some = Math.min(rows, HEIGHT - up);
    if (some > 0) c.fillRect(x, (HEIGHT - up - some) * cell + 1, width, some * cell - 2);
    up += rows;
  }
}
export { comingRows };

/** A piece in the middle of a box, for hold and next. */
export function drawPiece(c: CanvasRenderingContext2D, piece: Piece, x: number, y: number, width: number, height: number, cell: number, faint = false): void {
  const cells = SHAPES[piece][0];
  const wide = piece === I ? 4 : piece === O ? 2 : 3;
  const tall = piece === I ? 1 : 2;
  const low = Math.min(...cells.map(([, cy]) => cy));
  const left = x + (width - wide * cell) / 2;
  const top = y + (height - tall * cell) / 2;
  c.globalAlpha = faint ? 0.35 : 1;
  for (const [cx, cy] of cells) block(c, left + cx * cell, top + (tall - 1 - (cy - low)) * cell, cell, piece + 1);
  c.globalAlpha = 1;
}

interface Bit { x: number; y: number; vx: number; vy: number; colour: string; age: number }
interface Words { text: string; small: string; age: number }

/** What flies, fades and shakes over the player's own board. */
export class Effects {
  private bits: Bit[] = [];
  private rows: { y: number; age: number }[] = [];
  private trails: { x: number; top: number; bottom: number; age: number }[] = [];
  private words: Words | null = null;
  private jolt = 0;

  constructor(public calm: boolean) {}

  hear(event: GameEvent): void {
    if (event.type === 'drop' && event.rows) {
      const columns = new Map<number, number>();
      for (const [x, y] of event.cells) columns.set(x, Math.min(columns.get(x) ?? 99, y));
      for (const [x, y] of columns) this.trails.push({ x, top: y, bottom: y - event.rows, age: 0 });
      this.jolt = Math.max(this.jolt, 0.12);
    }
    if (event.type === 'rise') this.jolt = Math.max(this.jolt, 0.3);
    if (event.type !== 'clear') return;
    event.rows.forEach((y, n) => {
      this.rows.push({ y, age: 0 });
      if (!this.calm) event.cells[n].forEach((colour, x) => {
        for (let k = 0; k < (event.lines === 4 ? 3 : 1); k++) this.bits.push({ x: x + 0.5, y: y + 0.5, vx: (Math.random() - 0.5) * 9, vy: Math.random() * 9, colour: COLOURS[colour][0], age: 0 });
      });
    });
    if (event.lines === 4) this.jolt = Math.max(this.jolt, 0.4);
    const what = event.empty ? 'ALL CLEAR' : event.spin !== 'none' ? `${event.spin === 'mini' ? 'MINI ' : ''}T-SPIN${['', ' SINGLE', ' DOUBLE', ' TRIPLE'][event.lines]}` : event.lines === 4 ? 'STACK!' : ['', '', 'DOUBLE', 'TRIPLE'][event.lines];
    const extra = [event.streak ? 'Back to back' : '', event.combo > 0 ? `Combo ${event.combo}` : ''].filter(Boolean).join(' · ');
    if (what || extra) this.words = { text: what, small: extra, age: 0 };
  }

  draw(c: CanvasRenderingContext2D, cell: number, ms: number): void {
    const s = Math.min(0.1, ms / 1000);
    const up = (y: number) => (HEIGHT - y) * cell;
    this.trails = this.trails.filter((trail) => (trail.age += s) < 0.18);
    for (const { x, top, bottom, age } of this.trails) {
      c.fillStyle = `rgba(255,255,255,${0.16 * (1 - age / 0.18)})`;
      c.fillRect(x * cell, up(Math.min(top, HEIGHT)), cell, (Math.min(top, HEIGHT) - bottom) * cell);
    }
    this.rows = this.rows.filter((row) => (row.age += s) < 0.3);
    for (const { y, age } of this.rows) {
      // Fades from half bright: rows clear often, and a bright flash each time would be hard on the eyes.
      const wide = 1 - (age / 0.3) ** 2;
      c.fillStyle = `rgba(255,255,255,${0.5 * wide})`;
      c.fillRect((WIDTH * cell * (1 - wide)) / 2, up(y + 1), WIDTH * cell * wide, cell);
    }
    this.bits = this.bits.filter((bit) => (bit.age += s) < 0.7);
    for (const bit of this.bits) {
      bit.vy -= 30 * s;
      bit.x += bit.vx * s;
      bit.y += bit.vy * s;
      c.globalAlpha = 1 - bit.age / 0.7;
      c.fillStyle = bit.colour;
      c.fillRect((bit.x - 0.14) * cell, up(bit.y + 0.14), cell * 0.28, cell * 0.28);
    }
    c.globalAlpha = 1;
    if (this.words && (this.words.age += s) < 1.3) {
      const { text, small, age } = this.words;
      c.globalAlpha = Math.min(1, (1.3 - age) * 3);
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.strokeStyle = '#12101f';
      const middle = (WIDTH * cell) / 2;
      const y = cell * (5.5 - age);
      const write = (words: string, size: number, at: number, colour: string) => {
        c.font = `700 ${size}px "Barlow Condensed", sans-serif`;
        c.lineWidth = size * 0.22;
        c.strokeText(words, middle, at, WIDTH * cell * 0.96);
        c.fillStyle = colour;
        c.fillText(words, middle, at, WIDTH * cell * 0.96);
      };
      if (text) write(text, cell * 1.7, y, '#ffd35c');
      if (small) write(small, cell * 0.95, y + cell * 1.2, '#fff');
      c.globalAlpha = 1;
    }
  }

  /** How far the board has jumped down, in pixels. */
  shake(cell: number, ms: number): number {
    this.jolt = Math.max(0, this.jolt - (ms / 1000) * 1.6);
    return this.calm ? 0 : this.jolt * cell;
  }
}
