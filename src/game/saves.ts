/** What this device remembers. Other games may share the address, so every name starts with `stackable.`. */
import type { Attack, Game, Mode } from '../engine';
import { BUILD } from './online/build';

export type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Null where a browser does not let the page keep anything. */
export function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const ACTIONS = ['left', 'right', 'soft', 'hard', 'clockwise', 'counter', 'hold', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];
export type BotLevel = 'easy' | 'normal' | 'hard';
export type Solo = Exclude<Mode, 'versus'>;

export interface Settings {
  sound: number;
  music: number;
  vibration: boolean;
  /** Buttons on the screen, for playing by touch without gestures. */
  buttons: boolean;
  ghost: boolean;
  /** No shaking and no flying bits. */
  calm: boolean;
  /** Milliseconds a key is held before it repeats, and between repeats. */
  delay: number;
  repeat: number;
  /** Keyboard keys by their place on the keyboard, as in `KeyboardEvent.code`. */
  keys: Record<Action, string[]>;
  /** The last choices for a match against the computer, and online. */
  bots: number;
  botLevel: BotLevel;
  attack: Attack;
}

export const USUAL: Settings = {
  sound: 0.7, music: 0.4, vibration: true, buttons: false, ghost: true, calm: false, delay: 150, repeat: 33,
  keys: {
    left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], soft: ['ArrowDown', 'KeyS'], hard: ['Space'],
    clockwise: ['ArrowUp', 'KeyX'], counter: ['KeyZ', 'ControlLeft'], hold: ['KeyC', 'ShiftLeft'], pause: ['Escape', 'KeyP'],
  },
  bots: 1, botLevel: 'normal', attack: 'classic',
};

function read(key: string, storage: Storage | null): unknown {
  try {
    return JSON.parse(storage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, value: unknown, storage: Storage | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  } catch {
    // A full or closed storage should not stop a game.
  }
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Settings of an older version, or changed by hand, are used as far as they make sense. */
export function loadSettings(storage: Storage | null): Settings {
  const stored = read('stackable.settings', storage);
  if (!isObject(stored)) return structuredClone(USUAL);
  const number = (key: keyof Settings, from: number, to: number) => {
    const value = stored[key];
    return typeof value === 'number' && value >= from && value <= to ? value : (USUAL[key] as number);
  };
  const flag = (key: keyof Settings) => (typeof stored[key] === 'boolean' ? (stored[key] as boolean) : (USUAL[key] as boolean));
  const keys = isObject(stored.keys) ? stored.keys : {};
  return {
    sound: number('sound', 0, 1), music: number('music', 0, 1), vibration: flag('vibration'), buttons: flag('buttons'), ghost: flag('ghost'), calm: flag('calm'),
    delay: number('delay', 50, 400), repeat: number('repeat', 0, 150), bots: Math.round(number('bots', 1, 7)),
    botLevel: stored.botLevel === 'easy' || stored.botLevel === 'hard' ? stored.botLevel : 'normal',
    attack: stored.attack === 'modern' ? 'modern' : 'classic',
    keys: Object.fromEntries(ACTIONS.map((action) => {
      const list = keys[action];
      return [action, Array.isArray(list) && list.every((code) => typeof code === 'string') ? list.slice(0, 3) : [...USUAL.keys[action]]];
    })) as Settings['keys'],
  };
}
export const saveSettings = (settings: Settings, storage: Storage | null): void => write('stackable.settings', settings, storage);

/* ---------- Best results ---------- */

/** Points, or for a sprint its length in steps. */
export interface Best {
  value: number;
  lines: number;
  /** Milliseconds since 1970. */
  when: number;
}
export type Bests = Record<Solo, Best[]> & { wins: Record<BotLevel, number>; online: { played: number; won: number } };
const KEPT = 5;

export function loadBests(storage: Storage | null): Bests {
  const stored = read('stackable.bests', storage);
  const from = isObject(stored) ? stored : {};
  const list = (value: unknown): Best[] =>
    (Array.isArray(value) ? value : []).filter((one): one is Best => isObject(one) && [one.value, one.lines, one.when].every((n) => typeof n === 'number' && Number.isFinite(n))).slice(0, KEPT);
  const count = (value: unknown, key: string) => (isObject(value) && Number.isInteger(value[key]) ? (value[key] as number) : 0);
  return {
    marathon: list(from.marathon), sprint: list(from.sprint), ultra: list(from.ultra),
    wins: { easy: count(from.wins, 'easy'), normal: count(from.wins, 'normal'), hard: count(from.wins, 'hard') },
    online: { played: count(from.online, 'played'), won: count(from.online, 'won') },
  };
}
export const saveBests = (bests: Bests, storage: Storage | null): void => write('stackable.bests', bests, storage);

/** Puts a finished game in the list. Its place from 1, or null if it is not one of the best. */
export function addBest(bests: Bests, game: Game, when: number): number | null {
  const mode = game.setup.mode as Solo;
  // Only a whole sprint has a time.
  if (mode === 'sprint' && game.over !== 'done') return null;
  const best: Best = { value: mode === 'sprint' ? game.step : game.score, lines: game.lines, when };
  if (!best.value) return null;
  const list = [...bests[mode], best].sort((a, b) => (mode === 'sprint' ? a.value - b.value : b.value - a.value)).slice(0, KEPT);
  bests[mode] = list;
  const place = list.indexOf(best);
  return place < 0 ? null : place + 1;
}

/* ---------- A game that was interrupted ---------- */

/** Only for the same rules: after an update the pieces might not mean the same any more. */
export function loadPaused(storage: Storage | null): Game | null {
  const stored = read('stackable.paused', storage);
  if (!isObject(stored) || stored.build !== BUILD || !isObject(stored.game)) return null;
  const game = stored.game as unknown as Game;
  return Array.isArray(game.board) && game.board.length === 400 && game.over === null && game.falling && game.setup.mode !== 'versus' ? game : null;
}
export const savePaused = (game: Game | null, storage: Storage | null): void => write('stackable.paused', game && { build: BUILD, game }, storage);
