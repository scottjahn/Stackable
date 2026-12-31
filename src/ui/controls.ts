/** Keyboard, touch and gamepad, all turned into what `Hands` understands. */
import type { Hands } from '../game/hands';
import { ACTIONS, type Action, type Settings } from '../game/saves';

export interface Controls {
  /** Looks at the gamepad, which does not report by itself. */
  poll(): void;
  stop(): void;
}

export function act(hands: Hands, action: Action, down: boolean, pause: () => void): void {
  if (action === 'left' || action === 'right' || action === 'soft') return down ? hands.press(action) : hands.release(action);
  if (!down) return;
  if (action === 'pause') pause();
  else hands.tap(action);
}

/** Buttons of a usual gamepad. */
const PAD: Partial<Record<number, Action>> = { 0: 'clockwise', 1: 'counter', 2: 'counter', 3: 'clockwise', 4: 'hold', 5: 'hold', 9: 'pause', 12: 'hard', 13: 'soft', 14: 'left', 15: 'right' };

export function control(hands: Hands, settings: Settings, surface: HTMLElement, cell: () => number, pause: () => void): Controls {
  const actionOf = (code: string) => ACTIONS.find((action) => settings.keys[action].includes(code));
  const inField = (target: EventTarget | null) => target instanceof HTMLInputElement;
  const key = (event: KeyboardEvent) => {
    const action = actionOf(event.code);
    if (!action || inField(event.target) || event.metaKey || event.altKey) return;
    // A button that has the focus, on a result for example, still wants its space bar.
    if (event.target instanceof HTMLButtonElement && event.code === 'Space' && !surface.contains(event.target)) return;
    event.preventDefault();
    if (!event.repeat) act(hands, action, event.type === 'keydown', pause);
  };

  /* Drag to move, tap to turn, drag down to go faster, flick down to drop, flick up to hold. */
  let finger: { id: number; x: number; y: number; fromX: number; fromY: number; since: number; moved: boolean; soft: boolean; trail: [number, number][] } | null = null;
  const down = (event: PointerEvent) => {
    if ((event.target as HTMLElement).closest('button, a') || event.button > 0) return;
    event.preventDefault();
    if (finger) return void hands.tap('counter');
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY, fromX: event.clientX, fromY: event.clientY, since: event.timeStamp, moved: false, soft: false, trail: [[event.timeStamp, event.clientY]] };
  };
  const move = (event: PointerEvent) => {
    if (finger?.id !== event.pointerId) return;
    const size = Math.max(18, cell() * 0.95);
    finger.trail.push([event.timeStamp, event.clientY]);
    if (finger.trail.length > 12) finger.trail.shift();
    const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.fromY];
    // Going down, a finger drifts to the side a little without meaning it.
    const step = finger.soft ? size * 1.6 : size;
    if (Math.abs(dx) >= step) {
      const by = Math.trunc(dx / step);
      for (let n = 0; n < Math.abs(by); n++) hands.tap(by < 0 ? 'left' : 'right');
      finger.x += by * step;
      finger.moved = true;
    }
    if (!finger.soft && dy > size * 1.5 && dy > Math.abs(event.clientX - finger.fromX) && event.timeStamp - finger.since > 160) {
      finger.soft = finger.moved = true;
      hands.press('soft');
    }
    if (finger.soft && event.clientY < finger.trail[0][1] - size) {
      finger.soft = false;
      finger.fromY = event.clientY;
      hands.release('soft');
    }
  };
  const up = (event: PointerEvent) => {
    if (finger?.id !== event.pointerId) return;
    const { fromX, fromY, since, moved, soft, trail } = finger;
    finger = null;
    if (soft) hands.release('soft');
    if (event.type === 'pointercancel') return;
    const [dx, dy] = [event.clientX - fromX, event.clientY - fromY];
    const [then, before] = trail.find(([time]) => event.timeStamp - time < 90) ?? trail.at(-1)!;
    const took = event.timeStamp - since;
    let speed = (event.clientY - before) / Math.max(8, event.timeStamp - then);
    // A busy phone reports few places on the way, so a short gesture also counts as a whole.
    if (took < 350 && Math.abs(dy / took) > Math.abs(speed)) speed = dy / took;
    if (dy > 36 && speed > 0.7 && dy > Math.abs(dx)) hands.tap('hard');
    else if (dy < -36 && speed < -0.5 && -dy > Math.abs(dx) * 1.3) hands.tap('hold');
    else if (!moved && Math.hypot(dx, dy) < 14 && took < 350) hands.tap('clockwise');
  };

  const before = new Set<Action>();
  const poll = () => {
    const pad = navigator.getGamepads?.().find((one) => one?.connected);
    if (!pad) return;
    const now = new Set<Action>();
    pad.buttons.forEach((button, n) => button.pressed && PAD[n] && now.add(PAD[n]));
    if (pad.axes[0] < -0.6) now.add('left');
    if (pad.axes[0] > 0.6) now.add('right');
    if (pad.axes[1] > 0.7) now.add('soft');
    for (const action of ACTIONS) if (now.has(action) !== before.has(action)) act(hands, action, now.has(action), pause);
    before.clear();
    now.forEach((action) => before.add(action));
  };
  const blur = () => hands.letGo();
  window.addEventListener('keydown', key);
  window.addEventListener('keyup', key);
  window.addEventListener('blur', blur);
  surface.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return {
    poll,
    stop() {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
      surface.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      hands.letGo();
    },
  };
}
