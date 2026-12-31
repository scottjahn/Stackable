/** How big everything on the game screen is. The screen never scrolls, whatever its shape. */
import { HEIGHT, WIDTH } from '../engine';

export interface Layout {
  /** Wide screens have the others to the right. */
  wide: boolean;
  /** One square of the player's own board, in pixels. */
  cell: number;
  /** Width of the columns beside the board. */
  side: number;
  /** Width of the left one, which on a phone on its side has the buttons for moving under it. */
  left: number;
  meter: number;
  rivals: { where: 'right' | 'top' | 'left'; cell: number; columns: number } | null;
  buttons: number;
}

const GAP = 6;
/** Room for a name under a small board. */
const NAME = 16;
const half = (n: number) => Math.floor(n * 2) / 2;

/** The biggest small boards of which `count` fit in a space. */
function small(count: number, width: number, height: number, most: number): { cell: number; columns: number } {
  let best = { cell: 0, columns: 1 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const cell = Math.min(most, (width / columns - GAP) / WIDTH, (height / rows - NAME - GAP) / HEIGHT);
    if (cell > best.cell) best = { cell, columns };
  }
  return { ...best, cell: Math.max(1.5, Math.floor(best.cell * 10) / 10) };
}

/** Width of a button on a wide screen, the same as in styles.css. */
const wideButton = (width: number) => Math.min(74, Math.max(46, width * 0.075));

export function layoutFor(width: number, height: number, others: number, withButtons: boolean): Layout {
  const meter = others ? 10 : 0;
  if (width > height * 1.05) {
    const side = Math.min(130, Math.max(72, width * 0.1));
    const left = withButtons ? Math.max(side, 3 * wideButton(width) + 24) : side;
    const cell = half(Math.min((height - 16) / HEIGHT, 44, (width - left - side - GAP * 3) / WIDTH));
    if (!others) return { wide: true, cell, side, left, meter, rivals: null, buttons: withButtons ? 1 : 0 };
    const room = width - cell * WIDTH - meter - left - side - GAP * 6;
    return { wide: true, cell, side, left, meter, rivals: { where: 'right', ...small(others, Math.min(room, others === 1 ? cell * WIDTH : 760), height - 16 - (withButtons ? 72 : 0), cell * 0.8) }, buttons: withButtons ? 1 : 0 };
  }
  const buttons = withButtons ? 124 : 0;
  const side = Math.min(110, Math.max(56, width * 0.155));
  const free = height - buttons - 12;
  const cell = half(Math.min((width - side * 2 - meter - GAP * 4) / WIDTH, free / HEIGHT));
  const layout = { wide: false, cell, side, left: side, meter, buttons };
  if (!others) return { ...layout, rivals: null };
  const above = free - cell * HEIGHT;
  if (others > 1 && above >= 70) return { ...layout, rivals: { where: 'top', ...small(others, width - 12, Math.min(above, 210), cell * 0.6) } };
  // Under hold and the numbers.
  return { ...layout, rivals: { where: 'left', ...small(others, side, cell * HEIGHT - side * 0.8 - 128, cell * 0.6) } };
}
