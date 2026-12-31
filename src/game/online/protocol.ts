/**
 * What the browser and the server say to each other over `/ws`, as JSON. The browser says `hello` first, with the key to
 * its seat if it has one, so a connection that broke can be taken up again at any moment.
 *
 * A player's own board never waits for the network. The page plays it at once and sends the keys, each with its step; the
 * server plays the same keys with the same rules, and only what happens there counts.
 */
import { COMMANDS, MOST_PLAYERS, type Attack, type Game, type Input, type Rows } from '../../engine';

/** The longest name a player can have. */
export const PLAYER_NAME_LENGTH = 16;

/** Letters and digits that cannot be mistaken for one another, for the codes people read out to each other. */
export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const CODE = new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`);

/** A code as someone may have typed it, or null if it cannot be one. */
export function readCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  return CODE.test(code) ? code : null;
}

/** All that players can say to each other. */
export const PHRASES = {
  hello: 'Good luck!',
  nice: 'Nice stack!',
  ouch: 'Ouch.',
  close: 'That was close.',
  thanks: 'Thanks for the blocks.',
  sorry: 'Sorry, I was away.',
  again: 'One more?',
  goodGame: 'Good game.',
} as const;
export type Phrase = keyof typeof PHRASES;
/** Milliseconds from one phrase of a player to their next. */
export const PHRASE_GAP = 4000;

/** `[step, command]`, or `[step, TAKE]` when the next rows that were sent went on their way to the board. */
export type Key = [step: number, code: number];
/** The same as others see it, with the rows themselves: `[step, TAKE, rows, hole]`. */
export type SeenKey = Key | [step: number, code: number, rows: number, hole: number];
export const TAKE = COMMANDS.length;
/** Steps between two reports of a page, 20 a second. */
export const REPORT = 3;
/** Every so many steps a report comes with a fingerprint of the game. */
export const PRINT_EVERY = 300;
export const MOST_KEYS = 400;

export const inputOf = (key: SeenKey): Input => (key.length === 4 ? { rows: key[2], hole: key[3] } : COMMANDS[key[1]]);

export type ClientMessage =
  /** `build` says which rules this copy of the game has; `key` is a seat's private key. */
  | { type: 'hello'; build: string; key?: string }
  /** `seats` is how many can play, 2 to 8. */
  | { type: 'create'; name: string; seats: number; attack: Attack; createKey?: string }
  | { type: 'join'; code: string; name: string }
  /** Plays against whoever else is waiting. No name: strangers are not told one. */
  | { type: 'quickMatch'; attack: Attack; createKey?: string }
  /** Ready for the next match. */
  | { type: 'ready' }
  /** Starts with whoever is here. Only for the host. */
  | { type: 'start' }
  /** This player's keys up to, but not including, `step`. `epoch` says which state from the server they follow. */
  | { type: 'play'; epoch: number; step: number; keys: Key[]; print?: number }
  | { type: 'target'; player: number | null }
  /** Someone the match was waiting for is looking at the page again. */
  | { type: 'here' }
  | { type: 'say'; phrase: Phrase }
  | { type: 'leave' }
  /** Asks for a `pong`, to find out whether the connection still works. */
  | { type: 'ping' };

export interface Guest {
  name: string;
  here: boolean;
  /** Wants to play the next match. */
  ready: boolean;
}

export interface Room {
  code: string;
  kind: 'friend' | 'quick';
  attack: Attack;
  seats: number;
  guests: Guest[];
  /** This player, and whoever may start, by their place in `guests`. */
  me: number;
  host: number;
  playing: boolean;
  /** Milliseconds until the match begins by itself, if it is about to. */
  startsIn: number | null;
}

export interface OnlinePlayer {
  name: string;
  game: Game;
  alive: boolean;
  place: number | null;
  away: boolean;
}

export type OnlinePhase = { name: 'ready' | 'waiting'; ms: number; who: string } | { name: 'playing' | 'over' };

export type ServerMessage =
  | { type: 'hello'; version: string; needsKey: boolean }
  /** The server has other rules than this copy of the game. */
  | { type: 'reload'; version: string }
  /** The private key to the seat just taken. */
  | { type: 'seat'; key: string }
  | { type: 'room'; room: Room }
  /** The whole match: when it begins, after every new connection, and when a page and the server did not agree. */
  | { type: 'match'; number: number; epoch: number; /** Null for someone who only watches. */ me: number | null; players: OnlinePlayer[]; target: number | null; rows: Rows[]; phase: OnlinePhase }
  /** What others did: their number, the step they are at, and their keys since the last time. */
  | { type: 'seen'; players: [player: number, step: number, keys: SeenKey[]][] }
  /** Somebody sent this player rows. */
  | { type: 'rows'; rows: Rows }
  | { type: 'phase'; phase: OnlinePhase; away: number[] }
  | { type: 'out'; player: number; place: number }
  /** Somebody in the room said something. */
  | { type: 'said'; mine: boolean; name: string; phrase: Phrase }
  | { type: 'rejected'; message: string }
  /** The seat is no more. `message` says why, or is empty when the player gave it up. */
  | { type: 'gone'; message: string }
  /** The same seat was opened somewhere else, and this connection is no longer used. */
  | { type: 'replaced' }
  | { type: 'pong' };

/* ---------- Reading what a browser sent ---------- */

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, longest: number): string | undefined => (typeof value === 'string' && value.length <= longest ? value : undefined);
const count = (value: unknown, most: number): number | undefined => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most ? (value as number) : undefined);
/** A name on one line, without anything invisible, cut to length. */
export const cleanName = (name: string): string => name.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, PLAYER_NAME_LENGTH).trim();
const readAttack = (value: unknown): Attack | undefined => (value === 'classic' || value === 'modern' ? value : undefined);
const MOST_STEPS = 1e6;

function readKeys(value: unknown): Key[] | undefined {
  if (!Array.isArray(value) || value.length > MOST_KEYS) return undefined;
  const keys: Key[] = [];
  for (const one of value as unknown[]) {
    if (!Array.isArray(one) || one.length !== 2) return undefined;
    const [step, code] = [count(one[0], MOST_STEPS), count(one[1], TAKE)];
    if (step === undefined || code === undefined) return undefined;
    keys.push([step, code]);
  }
  return keys;
}

/** The message in a text from a browser, or null if it is not one. Nothing about it is trusted. */
export function readClientMessage(raw: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  const createKey = text(value.createKey, 100);
  const withKey = createKey ? { createKey } : {};
  switch (value.type) {
    case 'hello': {
      const build = text(value.build, 40);
      const key = text(value.key, 100);
      return build === undefined ? null : { type: 'hello', build, ...(key ? { key } : {}) };
    }
    case 'create': {
      const attack = readAttack(value.attack);
      const seats = count(value.seats, MOST_PLAYERS);
      return attack && seats && seats >= 2 ? { type: 'create', name: cleanName(text(value.name, 200) ?? ''), seats, attack, ...withKey } : null;
    }
    case 'join':
      return { type: 'join', code: readCode(text(value.code, 20) ?? '') ?? '', name: cleanName(text(value.name, 200) ?? '') };
    case 'quickMatch': {
      const attack = readAttack(value.attack);
      return attack ? { type: 'quickMatch', attack, ...withKey } : null;
    }
    case 'play': {
      const [epoch, step, keys] = [count(value.epoch, 1e6), count(value.step, MOST_STEPS), readKeys(value.keys)];
      const print = count(value.print, 0xffffffff);
      return epoch !== undefined && step !== undefined && keys ? { type: 'play', epoch, step, keys, ...(print === undefined ? {} : { print }) } : null;
    }
    case 'target': {
      const player = value.player === null ? null : count(value.player, MOST_PLAYERS - 1);
      return player === undefined ? null : { type: 'target', player };
    }
    case 'say':
      return typeof value.phrase === 'string' && Object.hasOwn(PHRASES, value.phrase) ? { type: 'say', phrase: value.phrase as Phrase } : null;
    case 'ready':
    case 'start':
    case 'here':
    case 'leave':
    case 'ping':
      return { type: value.type };
    default:
      return null;
  }
}
