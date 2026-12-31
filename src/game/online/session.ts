/**
 * This browser's side of online play: the connection, the seat, and the match. Phones cut connections whenever the
 * screen locks, so losing one is routine: it connects again by itself, shows its key, and is told how the match stands.
 */
import type { Attack } from '../../engine';
import type { Storage } from '../saves';
import { OnlineMatch } from './onlineMatch';
import type { ClientMessage, Phrase, Room, ServerMessage } from './protocol';
import { loadSeat, saveSeat } from './seat';
import { socketAddress } from './server';

/** `id` counts, so that the same words twice are two things said. */
export interface Said {
  id: number;
  mine: boolean;
  name: string;
  phrase: Phrase;
}

export interface OnlineSnapshot {
  /** `lost` keeps trying by itself. `outdated` and `replaced` have stopped for good. */
  link: 'connecting' | 'on' | 'lost' | 'outdated' | 'replaced';
  /** This device holds a seat, so there is a room or a match to go back to. */
  seated: boolean;
  /** This server only lets people make a match who have its key. */
  needsKey: boolean;
  /** The server's version, once it has said so. */
  version: string;
  /** Something was asked for and has not been answered. */
  asking: boolean;
  room: Room | null;
  /** When the match begins by itself, on this device's own clock. */
  startsAt: number | null;
  /** The last thing said in this room. */
  said: Said | null;
  /** This player does not want to see what others say. */
  muted: boolean;
  match: OnlineMatch | null;
  /** The last thing the server refused, or why the match is gone. */
  notice: string;
}

export interface Session {
  subscribe(listener: () => void): () => void;
  getSnapshot(): OnlineSnapshot;
  /** Connects, and stays connected until `close`. Can be opened again after that. */
  open(): void;
  close(): void;
  create(name: string, seats: number, attack: Attack, createKey: string): void;
  join(code: string, name: string): void;
  quickMatch(attack: Attack, createKey: string): void;
  ready(): void;
  start(): void;
  say(phrase: Phrase): void;
  mute(muted: boolean): void;
  /** Gives up the seat. */
  leave(): void;
}

/** The part of a WebSocket the session uses. */
export type Socket = Pick<WebSocket, 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose'>;

export interface SessionOptions {
  server: string;
  build: string;
  storage: Storage | null;
  connect?: (address: string) => Socket;
}

/** How long to wait before each new try. After the last it goes on at that pace. */
const TRIES = [300, 1000, 2000, 4000, 8000];
/** With no answer for this long, the connection counts as lost, whatever the browser believes. */
const PATIENCE = 6000;
/** How often to make sure the connection still works. */
const ASK_EVERY = 4000;

/** What the server does not answer. */
const QUIET = new Set<ClientMessage['type']>(['play', 'target', 'here', 'ready', 'start']);

export function openSession({ server, build, storage, connect = (address) => new WebSocket(address) }: SessionOptions): Session {
  const listeners = new Set<() => void>();
  const storedKey = () => {
    const seat = loadSeat(storage);
    return seat?.server === server ? seat.key : undefined;
  };
  // Also kept here, for browsers that store nothing.
  let key = storedKey();
  let state: OnlineSnapshot = { link: 'connecting', seated: key !== undefined, needsKey: false, version: '', asking: false, room: null, startsAt: null, said: null, muted: false, match: null, notice: '' };
  let socket: Socket | null = null;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let doubt: ReturnType<typeof setTimeout> | undefined;
  let asker: ReturnType<typeof setInterval> | undefined;
  let sayings = 0;

  function change(part: Partial<OnlineSnapshot>): void {
    state = { ...state, ...part };
    listeners.forEach((listener) => listener());
  }

  function send(message: ClientMessage): void {
    if (!socket || (state.link !== 'on' && message.type !== 'hello')) return;
    socket.send(JSON.stringify(message));
    // These get an answer. Without one the connection is dead, though the browser may not know it for minutes.
    if (!QUIET.has(message.type)) doubt ??= setTimeout(lose, PATIENCE);
  }

  function drop(): void {
    clearTimeout(doubt);
    clearTimeout(retry);
    doubt = retry = undefined;
    if (!socket) return;
    const old = socket;
    socket = old.onopen = old.onmessage = old.onclose = null;
    old.close();
  }

  function lose(): void {
    drop();
    state.match?.lost();
    change({ link: 'lost', ...(state.asking ? { asking: false, notice: 'The connection was lost before the server could answer. Try again.' } : {}) });
    retry = setTimeout(dial, TRIES[Math.min(tries++, TRIES.length - 1)]);
  }

  function dial(): void {
    drop();
    let made: Socket;
    try {
      made = connect(socketAddress(server));
    } catch {
      return lose();
    }
    socket = made;
    doubt = setTimeout(lose, PATIENCE);
    made.onopen = () => send({ type: 'hello', build, ...(key ? { key } : {}) });
    made.onmessage = ({ data }) => {
      clearTimeout(doubt);
      doubt = undefined;
      hear(JSON.parse(String(data)) as ServerMessage);
    };
    made.onclose = lose;
  }

  function forget(notice: string): void {
    const held = key;
    key = undefined;
    // Another window may have taken a new seat since.
    if (loadSeat(storage)?.key === held) saveSeat(null, storage);
    change({ seated: false, asking: false, room: null, startsAt: null, said: null, muted: false, match: null, notice });
  }

  /** Tells the server that somebody is looking, when the match waits for this player. */
  function here(): void {
    if (document.visibilityState !== 'hidden') send({ type: 'here' });
  }

  function hear(message: ServerMessage): void {
    switch (message.type) {
      case 'hello':
        tries = 0;
        return change({ link: 'on', needsKey: message.needsKey, version: message.version });
      case 'reload':
        drop();
        return change({ link: 'outdated', version: message.version });
      case 'replaced':
        drop();
        state.match?.lost();
        return change({ link: 'replaced' });
      case 'seat':
        ({ key } = message);
        saveSeat({ server, key }, storage);
        return change({ seated: true, asking: false, notice: '' });
      case 'room':
        return change({ room: message.room, startsAt: message.room.startsIn === null ? null : Date.now() + message.room.startsIn });
      case 'said':
        if (message.mine || !state.muted) change({ said: { id: ++sayings, mine: message.mine, name: message.name, phrase: message.phrase } });
        return;
      case 'match':
        if (state.match?.number === message.number) state.match.take(message);
        else change({ match: new OnlineMatch(message, send), notice: '' });
        if (message.phase.name === 'waiting') here();
        return;
      case 'seen':
        return state.match?.see(message.players);
      case 'rows':
        return state.match?.sentRows(message.rows);
      case 'phase':
        state.match?.setPhase(message.phase, message.away);
        if (message.phase.name === 'waiting') here();
        return;
      case 'out':
        return state.match?.out(message.player, message.place);
      case 'rejected':
        return change({ asking: false, notice: message.message });
      case 'gone':
        return forget(message.message);
      case 'pong':
        return;
    }
  }

  /** Back from a locked screen or a tunnel: find out at once whether the connection still works. */
  function wake(): void {
    if (document.visibilityState === 'hidden') return;
    if (state.link === 'on') {
      send({ type: 'ping' });
      here();
    } else if (retry !== undefined) dial();
  }

  function ask(message: ClientMessage): void {
    change({ asking: true, notice: '' });
    send(message);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    open() {
      window.addEventListener('online', wake);
      document.addEventListener('visibilitychange', wake);
      tries = 0;
      key = storedKey() ?? key;
      change({ link: 'connecting', seated: key !== undefined });
      clearInterval(asker);
      asker = setInterval(() => state.link === 'on' && document.visibilityState !== 'hidden' && send({ type: 'ping' }), ASK_EVERY);
      dial();
    },
    close() {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      clearInterval(asker);
      drop();
      change({ link: 'connecting', asking: false, room: null, startsAt: null, said: null, match: null });
    },
    create: (name, seats, attack, createKey) => ask({ type: 'create', name, seats, attack, ...(createKey ? { createKey } : {}) }),
    join: (code, name) => ask({ type: 'join', code, name }),
    quickMatch: (attack, createKey) => ask({ type: 'quickMatch', attack, ...(createKey ? { createKey } : {}) }),
    ready: () => send({ type: 'ready' }),
    start: () => send({ type: 'start' }),
    say: (phrase) => send({ type: 'say', phrase }),
    mute: (muted) => change({ muted, ...(muted && !state.said?.mine ? { said: null } : {}) }),
    leave() {
      send({ type: 'leave' });
      forget('');
    },
  };
}
