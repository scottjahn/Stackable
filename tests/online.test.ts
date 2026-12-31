/** Whole online matches: the real lobby and the real client, with a slow and unreliable line between them. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot } from '../src/ai/bot';
import { printOf } from '../src/engine';
import type { Hands } from '../src/game/hands';
import { readClientMessage, type ClientMessage, type ServerMessage } from '../src/game/online/protocol';
import { openSession, type Session, type Socket } from '../src/game/online/session';
import type { BotLevel } from '../src/game/saves';
import type { LiveMatch } from '../src/server/live';
import { Lobby, type LobbyOptions } from '../src/server/lobby';
import { memory } from './memory';

let lobbies: Lobby[];
let people: Person[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  lobbies = [];
  people = [];
});
afterEach(() => {
  people.forEach((person) => person.session.close());
  lobbies.forEach((lobby) => lobby.close());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(options: Partial<LobbyOptions> = {}): Lobby & { notes: string[] } {
  const notes: string[] = [];
  const lobby = Object.assign(new Lobby({ build: 'dev', version: '1', maxRooms: 5, log: (note) => notes.push(note), ...options }), { notes });
  lobbies.push(lobby);
  return lobby;
}

interface Person {
  session: Session;
  now(): ReturnType<Session['getSnapshot']>;
  /** Cuts the line. While `offline`, no new one can be made. */
  cut(offline?: boolean): void;
  back(): void;
  /** Stands still: no frames, as when a phone's screen is off. */
  asleep: boolean;
  frame(): void;
  sent: number;
}

/** Someone with a page. A computer player is at the keys if `level` is given. */
function person(lobby: Lobby, { delay = 40, level, seed = 1 }: { delay?: number; level?: BotLevel; seed?: number } = {}): Person {
  let offline = false;
  let line: { close(): void } | null = null;
  const connect = (): Socket => {
    const socket: Socket = { onopen: null, onmessage: null, onclose: null, send: () => {}, close: () => end() };
    let up = true;
    const end = () => {
      if (!up) return;
      up = false;
      setTimeout(() => server?.closed(), delay);
      setTimeout(() => socket.onclose?.call(null as never, {} as CloseEvent), 0);
    };
    let server: ReturnType<Lobby['connect']> | null = null;
    if (offline) {
      setTimeout(end, 10);
      return socket;
    }
    line = { close: end };
    setTimeout(() => {
      if (!up) return;
      server = lobby.connect({
        address: 'a',
        send: (message) => { const text = JSON.stringify(message); setTimeout(() => up && socket.onmessage?.call(null as never, { data: text } as MessageEvent), delay); },
        close: end,
      });
      socket.onopen?.call(null as never, {} as Event);
    }, delay);
    socket.send = (text) => { me.sent++; setTimeout(() => up && server?.receive(String(text)), delay); };
    return socket;
  };
  const session = openSession({ server: 'https://s/', build: 'dev', storage: memory(), connect });
  const bot = level && new Bot(level, seed);
  const hands = { take: () => { const match = session.getSnapshot().match; return bot && match ? bot.take(match.players[match.mine].game) : []; }, settle: () => {} } as unknown as Hands;
  const me: Person = {
    session, now: session.getSnapshot, asleep: false, sent: 0,
    cut: (stay = false) => { offline = stay; line?.close(); },
    back: () => void (offline = false),
    frame: () => { if (!me.asleep) session.getSnapshot().match?.frame(1000 / 60, hands); },
  };
  people.push(me);
  session.open();
  return me;
}
/** Lets time pass for everybody, frame by frame. */
function pass(seconds: number, until: () => boolean = () => false): void {
  for (let n = 0; n < seconds * 60 && !until(); n++) {
    vi.advanceTimersByTime(n % 3 === 2 ? 16 : 17);
    people.forEach((one) => one.frame());
  }
}
function room(lobby: Lobby, count: number, seats = count, levels: (BotLevel | undefined)[] = [], delay = 40): Person[] {
  const all = Array.from({ length: count }, (_, n) => person(lobby, { level: levels[n], seed: n + 5, delay }));
  pass(0.5);
  all[0].session.create('P0', seats, 'classic', '');
  pass(0.5);
  all.slice(1).forEach((one, n) => { one.session.join(all[0].now().room!.code, `P${n + 1}`); pass(0.2); });
  return all;
}
const phase = (one: Person) => one.now().match?.phase.name;

describe('two players', () => {
  it('start as soon as the second is there, with the same pieces', () => {
    const [ann, ben] = room(open(), 2);
    pass(0.2);
    expect([phase(ann), phase(ben)]).toEqual(['ready', 'ready']);
    expect(ann.now().match!.players.map(({ name }) => name)).toEqual(['P0', 'P1']);
    expect([ann.now().match!.mine, ben.now().match!.mine]).toEqual([0, 1]);
    pass(4);
    expect([phase(ann), phase(ben)]).toEqual(['playing', 'playing']);
    expect(ann.now().match!.players[0].game.falling!.piece).toBe(ben.now().match!.players[1].game.falling!.piece);
  });

  it.each([[5, 'near'], [150, 'far away']])('play to the end and agree on everything, %i ms (%s)', (delay) => {
    const lobby = open();
    const [ann, ben] = room(lobby, 2, 2, ['hard', 'easy'], delay);
    pass(400, () => phase(ann) === 'over' && phase(ben) === 'over');
    pass(2);
    const [a, b] = [ann.now().match!, ben.now().match!];
    expect(a.players.map(({ place }) => place).toSorted()).toEqual([1, 2]);
    expect(b.players.map(({ place }) => place)).toEqual(a.players.map(({ place }) => place));
    expect(a.players[0].game.sent).toBeGreaterThan(3);
    // What each saw of the other is what the other did.
    // The winner's own board plays on for a moment, until word of it arrives, so the server's is the one to compare with.
    const [held] = (lobby as unknown as { rooms: Map<string, { match: LiveMatch }> }).rooms.values();
    const loser = a.players.findIndex(({ place }) => place === 2);
    held.match.players.forEach(({ game }, n) => {
      expect(printOf([b, a][n].players[n].game)).toBe(printOf(game));
      if (n === loser) expect(printOf([a, b][n].players[n].game)).toBe(printOf(game));
    });
    // Nobody had to be corrected.
    expect(lobby.notes.filter((note) => !/match \d/.test(note))).toEqual([]);
  });

  it('see each other with little delay', () => {
    const [ann, ben] = room(open(), 2, 2, ['normal', 'normal']);
    pass(20);
    const behind = ben.now().match!.players[1].game.step - ann.now().match!.players[1].game.step;
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(24);
    expect(ann.sent).toBeLessThan(20 * 24);
  });

  it('wait for a lost connection, then go on where they were', () => {
    const [ann, ben] = room(open(), 2, 2, ['normal', 'normal']);
    pass(15);
    ben.cut(true);
    pass(5);
    expect(ann.now().match!.phase).toMatchObject({ name: 'waiting', who: 'P1' });
    const { step } = ann.now().match!.players[0].game;
    pass(3);
    expect(ann.now().match!.players[0].game.step).toBe(step);
    ben.back();
    pass(14);
    expect([phase(ann), phase(ben)]).toEqual(['playing', 'playing']);
    expect(ben.now().match!.players[1].game.step).toBeGreaterThan(700);
  });

  it('wait for someone whose screen is off, but not for more than half a minute in all', () => {
    const [ann, ben] = room(open(), 2, 2, ['normal', 'normal']);
    pass(10);
    ben.asleep = true;
    (document as { visibilityState: string }).visibilityState = 'hidden';
    pass(4);
    expect(phase(ann)).toBe('waiting');
    pass(30);
    expect(phase(ann)).toBe('over');
    expect(ann.now().match!.players.map(({ place }) => place)).toEqual([1, 2]);
  });

  it('do not wait forever for someone who keeps stopping', () => {
    const [ann, ben] = room(open(), 2, 2, ['normal', 'normal']);
    pass(5);
    ben.asleep = true;
    pass(90, () => phase(ann) === 'over');
    expect(ann.now().match!.players.map(({ place }) => place)).toEqual([1, 2]);
  });

  it('play again when both want to', () => {
    const [ann, ben] = room(open(), 2, 2, ['normal']);
    pass(200, () => phase(ann) === 'over');
    pass(1);
    ann.session.ready();
    pass(0.5);
    expect(ben.now().room!.guests[0].ready).toBe(true);
    expect(ben.now().match!.number).toBe(1);
    ben.session.ready();
    pass(0.5);
    expect(ben.now().match).toMatchObject({ number: 2, phase: { name: 'ready' } });
  });

  it('win when the other one leaves', () => {
    const [ann, ben] = room(open(), 2);
    pass(6);
    ben.session.leave();
    pass(0.5);
    expect(ann.now().match!.players.map(({ place }) => place)).toEqual([1, 2]);
    expect(phase(ann)).toBe('over');
    expect(ann.now().room!.guests.length).toBe(1);
  });
});

describe('more players', () => {
  it('play with eight until one is left, and everybody sees the same places', () => {
    const lobby = open();
    const all = room(lobby, 8, 8, ['hard', 'easy', 'normal', 'easy', 'hard', 'easy', 'normal', 'easy']);
    pass(420, () => all.every((one) => phase(one) === 'over'));
    pass(1);
    const places = all[0].now().match!.players.map(({ place }) => place);
    expect(places.toSorted()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const one of all) expect(one.now().match!.players.map(({ place }) => place)).toEqual(places);
    expect(lobby.notes.filter((note) => !/match \d/.test(note))).toEqual([]);
  });

  it('begin when the host says so, and nobody else', () => {
    const all = room(open(), 3, 8);
    expect(all[0].now().match).toBeNull();
    all[1].session.start();
    pass(0.5);
    expect(all[1].now().notice).toMatch(/host/);
    all[0].session.start();
    pass(0.5);
    expect(all.map(phase)).toEqual(['ready', 'ready', 'ready']);
    expect(all[2].now().match!.players.length).toBe(3);
  });

  it('let someone who comes later watch, and play in the next match', () => {
    const lobby = open();
    const all = room(lobby, 2, 4, ['hard', 'easy']);
    all[0].session.start();
    pass(10);
    const late = person(lobby);
    pass(0.5);
    late.session.join(all[0].now().room!.code, 'Late');
    pass(2);
    expect(late.now().match).toMatchObject({ watching: true, players: [{ name: 'P0' }, { name: 'P1' }] });
    expect(late.now().match!.players[0].game.step).toBeGreaterThan(300);
    pass(300, () => phase(all[0]) === 'over');
    pass(1);
    all.forEach((one) => one.session.ready());
    pass(1);
    expect(late.now().match).toMatchObject({ number: 2, watching: false, mine: 2 });
  });

  it('do not wait long for one when others are playing', () => {
    const all = room(open(), 3, 3, ['normal', 'normal', 'normal']);
    pass(10);
    all[2].cut(true);
    pass(13);
    expect(all[0].now().match!.players[2]).toMatchObject({ alive: false, place: 3 });
    expect(phase(all[0])).toBe('playing');
  });

  it('can pick whom to send to', () => {
    const all = room(open(), 3, 3, ['hard']);
    pass(4);
    all[0].now().match!.pick(2);
    pass(200, () => all[0].now().match!.players[0].game.sent >= 8);
    pass(3);
    const coming = (n: number) => all[0].now().match!.players[n].game;
    const got = (n: number) => coming(n).board.filter((c) => c === 8).length + coming(n).pending.length;
    expect(got(2)).toBeGreaterThan(0);
    expect(got(1)).toBe(0);
  });

  it('find each other in a quick match without names', () => {
    const lobby = open();
    const all = [person(lobby), person(lobby), person(lobby)];
    pass(0.5);
    for (const one of all) { one.session.quickMatch('classic', ''); pass(1); }
    expect(all[2].now().startsAt).not.toBeNull();
    expect(all[2].now().match).toBeNull();
    pass(5);
    expect(all[2].now().match!.players.map(({ name }) => name)).toEqual(['Player 1', 'Player 2', 'Player 3']);
  });
});

describe('the server believes nothing', () => {
  /** A connection without the game behind it. */
  function stranger(lobby: Lobby, address = 'b') {
    const heard: ServerMessage[] = [];
    let closed = false;
    const line = lobby.connect({ address, send: (message) => heard.push(structuredClone(message)), close: () => (closed = true) });
    const say = (message: ClientMessage) => line.receive(JSON.stringify(message));
    const last = <T extends ServerMessage['type']>(type: T) => heard.findLast((message) => message.type === type) as Extract<ServerMessage, { type: T }> | undefined;
    say({ type: 'hello', build: 'dev' });
    return { heard, say, last, raw: line.receive, isClosed: () => closed };
  }
  function pair(lobby: Lobby) {
    const [one, two] = [stranger(lobby), stranger(lobby)];
    one.say({ type: 'create', name: '', seats: 2, attack: 'classic' });
    two.say({ type: 'join', code: one.last('room')!.room.code, name: '' });
    vi.advanceTimersByTime(3000);
    return [one, two];
  }

  it('sends the true board to a page that runs ahead, takes rows nobody sent, or has another board', () => {
    const lobby = open();
    const [one] = pair(lobby);
    const correct = (message: Partial<Extract<ClientMessage, { type: 'play' }>>) => {
      const { epoch } = one.last('match')!;
      one.say({ type: 'play', epoch, step: 0, keys: [], ...message });
      expect(one.last('match')!.epoch).toBe(epoch + 1);
    };
    correct({ step: 5000 });
    correct({ step: 3, keys: [[1, 8]] });
    correct({ step: 6, keys: [], print: 1 });
    correct({ step: 9, keys: [[8, 1], [7, 1]] });
    expect(lobby.notes.some((note) => /has another board/.test(note))).toBe(true);
    const { epoch, players } = one.last('match')!;
    // Keys from before the correction no longer count.
    one.say({ type: 'play', epoch: epoch - 1, step: players[0].game.step + 3, keys: [] });
    expect(one.last('match')!.epoch).toBe(epoch);
  });

  it('reads only what it knows', () => {
    for (const text of ['', '7', '[]', '{"type":"play","epoch":1,"step":3,"keys":[[1,9]]}', '{"type":"play","epoch":1,"step":3,"keys":[[-1,2]]}', '{"type":"play","epoch":1,"step":3,"keys":[["1",2]]}',
      '{"type":"create","seats":9,"attack":"classic"}', '{"type":"create","seats":1,"attack":"classic"}', '{"type":"create","seats":2,"attack":"x"}', '{"type":"say","phrase":"toString"}', '{"type":"target","player":8}']) expect(readClientMessage(text)).toBeNull();
    expect(readClientMessage('{"type":"create","name":" a\\u0000  b ","seats":3,"attack":"modern","more":1}')).toEqual({ type: 'create', name: 'a b', seats: 3, attack: 'modern' });
  });

  it('keeps strangers out, and stops guessing', () => {
    const lobby = open({ createKey: 'secret', maxRooms: 1 });
    const one = stranger(lobby);
    one.say({ type: 'create', name: '', seats: 2, attack: 'classic' });
    expect(one.last('rejected')!.message).toMatch(/key/);
    one.say({ type: 'create', name: '', seats: 2, attack: 'classic', createKey: 'secret' });
    expect(one.last('room')).toBeDefined();
    const two = stranger(lobby, 'c');
    two.say({ type: 'create', name: '', seats: 2, attack: 'classic', createKey: 'secret' });
    expect(two.last('rejected')!.message).toMatch(/full/);
    for (let n = 0; n < 40; n++) two.say({ type: 'join', code: 'AAAAAA', name: '' });
    expect(two.last('rejected')!.message).toMatch(/Too many/);
    two.say({ type: 'join', code: one.last('room')!.room.code, name: '' });
    expect(two.last('room')).toBeUndefined();
  });

  it('turns away other versions, floods, and a third player', () => {
    const lobby = open();
    const old = stranger(lobby);
    old.say({ type: 'hello', build: 'old' });
    expect(old.last('reload')).toBeDefined();
    const [one] = pair(lobby);
    const third = stranger(lobby);
    third.say({ type: 'join', code: one.last('room')!.room.code, name: '' });
    expect(third.last('rejected')!.message).toMatch(/full/);
    for (let n = 0; n < 700; n++) third.say({ type: 'ping' });
    expect(third.isClosed()).toBe(true);
  });

  it('clears away rooms that nobody uses', () => {
    const lobby = open();
    const [ann, ben] = room(lobby, 2, 2, ['normal']);
    pass(200, () => phase(ann) === 'over');
    ann.session.close();
    ben.session.close();
    vi.advanceTimersByTime(6 * 60_000);
    expect(lobby.count()).toEqual({ rooms: 0, playing: 0 });
  });
});
