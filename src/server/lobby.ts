/**
 * Every room on the server, and who is connected to it. It knows nothing about sockets: a connection is something to send
 * messages to, so tests can play whole evenings without a network. Rooms are only kept in memory; a match takes minutes.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { MOST_PLAYERS, type Attack } from '../engine';
import { CODE_LENGTH, CODE_LETTERS, PHRASE_GAP, readClientMessage, type ClientMessage, type Room, type ServerMessage } from '../game/online/protocol';
import { LiveMatch } from './live';

export interface LobbyOptions {
  /** Which rules this server has. A browser with others is told to update. */
  build: string;
  version: string;
  /** If set, making a room takes this key, so strangers cannot. */
  createKey?: string;
  maxRooms: number;
  log?: (message: string) => void;
}

/** One browser, as far as the lobby can tell. */
export interface Link {
  /** Where it comes from, to limit how fast one address can guess. */
  address: string;
  send(message: ServerMessage): void;
  close(): void;
}

/** What the lobby wants to hear about a connection. */
export interface Line {
  receive(text: string): void;
  closed(): void;
}

interface Guest {
  name: string;
  /** A fingerprint of the seat's private key; the key itself is never kept. */
  keyHash: string;
  link: Link | null;
  ready: boolean;
  /** Their number in the match that is on, or null for someone who came later. */
  player: number | null;
  /** When the connection was lost. */
  since: number;
}

interface OpenRoom {
  code: string;
  kind: Room['kind'];
  attack: Attack;
  seats: number;
  guests: Guest[];
  match: LiveMatch | null;
  /** Matches begun. */
  number: number;
  /** The match is over, but its players still see how it ended. */
  startsAt: number | null;
  ticker?: ReturnType<typeof setInterval>;
  touched: number;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** How often matches are looked at and players see each other. With many players, a little less often. */
const TICK = { few: 50, many: 80 };
/** Strangers who found each other wait this long for more to come. */
const GATHER = 6 * SECOND;
/** A room goes when nothing has happened for this long, and a seat when nobody has sat in it for so long. */
const UNUSED = 60 * MINUTE;
const EMPTY_SEAT = 3 * MINUTE;
/** Wrong codes and keys one address may try in a minute. */
const GUESSES = 30;
/** Messages one connection may send in ten seconds. A page that plays sends 200. */
const MESSAGES = 600;

const hash = (key: string): string => createHash('sha256').update(key).digest('hex');
const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Something the player asked for that cannot be done, in words for them. */
class Refusal extends Error {}

type Held = { room: OpenRoom; guest: Guest };

export class Lobby {
  private readonly rooms = new Map<string, OpenRoom>();
  /** Which seat a key opens, by the key's fingerprint. */
  private readonly seats = new Map<string, Held>();
  private guesses = new Map<string, number>();
  private readonly sweeper: ReturnType<typeof setInterval>;
  private readonly note: (message: string) => void;

  constructor(private readonly options: LobbyOptions) {
    this.note = options.log ?? (() => {});
    this.sweeper = setInterval(() => this.sweep(), MINUTE);
  }

  /** How busy the server is. */
  count(): { rooms: number; playing: number } {
    return { rooms: this.rooms.size, playing: [...this.rooms.values()].filter((room) => this.isPlaying(room)).length };
  }

  close(): void {
    clearInterval(this.sweeper);
    for (const room of this.rooms.values()) clearInterval(room.ticker);
  }

  private readonly isPlaying = ({ match }: OpenRoom): boolean => match !== null && !match.over;

  connect(link: Link): Line {
    let greeted = false;
    let at: Held | null = null;
    let messages = 0;
    let since = Date.now();
    let lastSaid = 0;

    /** The seat this connection holds, unless the room has gone or the seat was opened somewhere else. */
    const held = () => (at && this.seats.get(at.guest.keyHash) === at && at.guest.link === link ? at : null);

    const handle = (message: ClientMessage): void => {
      if (message.type === 'ping') return link.send({ type: 'pong' });
      if (message.type === 'hello') {
        const { version, createKey, build } = this.options;
        if (message.build !== build) return link.send({ type: 'reload', version });
        // Turned away without a word, a browser waits longer before each new try.
        if (message.key && this.triedTooMuch(link)) return link.close();
        greeted = true;
        link.send({ type: 'hello', version, needsKey: createKey !== undefined });
        if (message.key && !held()) at = this.comeBack(link, message.key);
        return;
      }
      if (!greeted) return;
      const mine = held();
      if (!mine) {
        if (message.type === 'create' || message.type === 'join' || message.type === 'quickMatch') at = this.enter(link, message);
        // Anything else is about a seat that is gone, and its owner has been told.
        return;
      }
      const { room, guest } = mine;
      const { match } = room;
      switch (message.type) {
        case 'play':
          if (match && guest.player !== null) match.play(guest.player, message, Date.now());
          return;
        case 'target':
          if (match && guest.player !== null) match.target(guest.player, message.player);
          return;
        case 'here':
          if (match && guest.player !== null) match.here(guest.player, Date.now());
          return;
        case 'ready':
          return this.ready(room, guest);
        case 'start':
          if (this.isPlaying(room)) return;
          if (this.hostOf(room) !== guest) throw new Refusal('Only the host can start the match.');
          if (room.guests.filter((one) => one.link).length < 2) throw new Refusal('Nobody else is here yet.');
          return this.begin(room);
        case 'say':
          if (Date.now() - lastSaid < PHRASE_GAP - SECOND) return link.send({ type: 'pong' });
          lastSaid = Date.now();
          return room.guests.forEach((to) => to.link?.send({ type: 'said', mine: to === guest, name: this.nameOf(room, guest), phrase: message.phrase }));
        case 'leave':
          at = null;
          return this.leave(room, guest, '');
        default:
          throw new Refusal('You already have a seat in a match.');
      }
    };

    return {
      receive: (text) => {
        const now = Date.now();
        if (now - since > 10 * SECOND) [messages, since] = [0, now];
        if (++messages > MESSAGES) return link.close();
        const message = readClientMessage(text);
        if (!message) return;
        try {
          handle(message);
        } catch (e) {
          if (!(e instanceof Refusal)) this.note(`Something went wrong: ${(e as Error).stack}`);
          link.send({ type: 'rejected', message: e instanceof Refusal ? e.message : 'Something went wrong on the server.' });
        }
      },
      closed: () => {
        const mine = held();
        if (!mine) return;
        const { room, guest } = mine;
        guest.link = null;
        guest.since = Date.now();
        if (room.match && guest.player !== null) room.match.link(guest.player, false, Date.now());
        this.gather(room);
        this.tell(room);
      },
    };
  }

  /* ---------- Taking and leaving a seat ---------- */

  private enter(link: Link, message: Extract<ClientMessage, { type: 'create' | 'join' | 'quickMatch' }>): Held {
    const { createKey } = this.options;
    if (message.type === 'join') {
      this.mayGuess(link);
      const room = this.rooms.get(message.code);
      if (!room || room.kind !== 'friend') {
        this.wrong(link);
        throw new Refusal('There is no match with that code. Check it with the person who sent it.');
      }
      if (room.guests.length >= room.seats) throw new Refusal('That match is full.');
      return this.sit(link, room, message.name);
    }
    if (createKey !== undefined) {
      this.mayGuess(link);
      if (!same(hash(message.createKey ?? ''), hash(createKey))) {
        this.wrong(link);
        throw new Refusal('This server only makes matches for people who have its key. Check the key.');
      }
    }
    if (message.type === 'quickMatch') {
      const waiting = [...this.rooms.values()].find((room) => room.kind === 'quick' && room.attack === message.attack && !this.isPlaying(room) && room.guests.length < room.seats && room.guests.some((guest) => guest.link));
      if (waiting) return this.sit(link, waiting, '');
    }
    this.makeRoom();
    const room: OpenRoom = {
      code: this.newCode(), kind: message.type === 'create' ? 'friend' : 'quick', attack: message.attack, seats: message.type === 'create' ? message.seats : MOST_PLAYERS,
      guests: [], match: null, number: 0, startsAt: null, touched: Date.now(),
    };
    this.rooms.set(room.code, room);
    return this.sit(link, room, message.type === 'create' ? message.name : '');
  }

  private sit(link: Link, room: OpenRoom, name: string): Held {
    const key = randomBytes(24).toString('base64url');
    const guest: Guest = { name, keyHash: hash(key), link, ready: true, player: null, since: 0 };
    const held = { room, guest };
    room.guests.push(guest);
    this.seats.set(guest.keyHash, held);
    link.send({ type: 'seat', key });
    // Whoever comes during a match watches the rest of it.
    if (this.isPlaying(room)) room.match!.show(null, Date.now(), (message) => link.send(message));
    this.gather(room);
    this.tell(room);
    return held;
  }

  private comeBack(link: Link, key: string): Held | null {
    const held = this.seats.get(hash(key));
    if (!held) {
      this.wrong(link);
      link.send({ type: 'gone', message: 'That match is over, or the server was restarted.' });
      return null;
    }
    const { room, guest } = held;
    const before = guest.link;
    guest.link = link;
    // Only the newest connection counts, so nothing that is still on its way over the old one can do anything.
    before?.send({ type: 'replaced' });
    before?.close();
    if (room.match) {
      room.match.show(guest.player, Date.now(), (message) => link.send(message));
      if (guest.player !== null) room.match.link(guest.player, true, Date.now());
    }
    this.gather(room);
    this.tell(room);
    return held;
  }

  private leave(room: OpenRoom, guest: Guest, why: string): void {
    const { link, player } = guest;
    guest.link = null;
    room.guests = room.guests.filter((one) => one !== guest);
    this.seats.delete(guest.keyHash);
    link?.send({ type: 'gone', message: why });
    if (room.match && player !== null) room.match.leave(player, Date.now());
    if (!room.guests.length) return this.remove(room, '');
    if (room.match?.over) this.finish(room);
    this.gather(room);
    this.tell(room);
  }

  /* ---------- Beginning and playing ---------- */

  private hostOf = (room: OpenRoom): Guest => room.guests.find((guest) => guest.link) ?? room.guests[0];
  /** Strangers are not told names, and not everybody gives one. */
  private nameOf = (room: OpenRoom, guest: Guest): string => guest.name || `Player ${room.guests.indexOf(guest) + 1}`;

  private ready(room: OpenRoom, guest: Guest): void {
    if (this.isPlaying(room)) return;
    guest.ready = true;
    this.gather(room);
    this.tell(room);
  }

  /** Begins a match as soon as everybody who should be there is. */
  private gather(room: OpenRoom): void {
    if (this.isPlaying(room)) return;
    const here = room.guests.filter((guest) => guest.link);
    const everyone = here.length >= 2 && here.every((guest) => guest.ready);
    if (!everyone) return void (room.startsAt = null);
    // The first match waits until the room is full or the host starts it. Later ones, for everybody who is still here.
    if (room.guests.length === here.length && (here.length === room.seats || (room.number > 0 && room.kind === 'friend'))) return this.begin(room);
    if (room.kind !== 'quick' || room.startsAt !== null) return;
    const at = (room.startsAt = Date.now() + GATHER);
    setTimeout(() => {
      if (room.startsAt === at && this.rooms.get(room.code) === room) this.begin(room);
    }, GATHER).unref?.();
  }

  private begin(room: OpenRoom): void {
    const here = room.guests.filter((guest) => guest.link);
    const names = here.map((guest) => this.nameOf(room, guest));
    room.guests.forEach((guest) => {
      const at = here.indexOf(guest);
      guest.player = at < 0 ? null : at;
      guest.ready = false;
    });
    room.startsAt = null;
    room.touched = Date.now();
    room.number++;
    const match = new LiveMatch({
      number: room.number, names, attack: room.attack, seed: randomBytes(4).readInt32LE(), now: Date.now(),
      send: (player, message) => {
        for (const guest of room.guests) if (player === null || guest.player === player) guest.link?.send(message);
      },
      log: (message) => this.note(`${room.code}: ${message}`),
    });
    room.match = match;
    for (const guest of room.guests) if (guest.link) match.show(guest.player, Date.now(), (message) => guest.link!.send(message));
    clearInterval(room.ticker);
    room.ticker = setInterval(() => this.tick(room), names.length > 2 ? TICK.many : TICK.few);
    this.tell(room);
    this.note(`${room.code}: match ${room.number} begins with ${names.length}, ${this.count().playing} being played`);
  }

  private tick(room: OpenRoom): void {
    try {
      room.match!.tick(Date.now());
    } catch (e) {
      this.note(`Something went wrong in ${room.code}: ${(e as Error).stack}`);
      return this.remove(room, 'Something went wrong on the server.');
    }
    if (room.match!.over) this.finish(room);
  }

  private finish(room: OpenRoom): void {
    if (!room.ticker) return;
    clearInterval(room.ticker);
    room.ticker = undefined;
    room.touched = Date.now();
    const winner = room.match!.players.find(({ place }) => place === 1);
    this.note(`${room.code}: match ${room.number} is over after ${Math.round(Math.max(...room.match!.players.map(({ game }) => game.step)) / 60)} s${winner ? `, ${winner.game.stacks} stacks won it` : ''}`);
    this.tell(room);
  }

  private tell(room: OpenRoom): void {
    const guests = room.guests.map((guest) => ({ name: this.nameOf(room, guest), here: guest.link !== null, ready: guest.ready }));
    room.guests.forEach((guest, me) => guest.link?.send({
      type: 'room',
      room: {
        code: room.code, kind: room.kind, attack: room.attack, seats: room.seats, guests, me, host: room.guests.indexOf(this.hostOf(room)), playing: this.isPlaying(room),
        startsIn: room.startsAt === null ? null : Math.max(0, room.startsAt - Date.now()),
      },
    }));
  }

  /* ---------- Keeping rooms ---------- */

  private remove(room: OpenRoom, why: string): void {
    clearInterval(room.ticker);
    room.ticker = undefined;
    this.rooms.delete(room.code);
    for (const guest of room.guests) {
      this.seats.delete(guest.keyHash);
      guest.link?.send({ type: 'gone', message: why });
      guest.link = null;
    }
  }

  /** Clears away what nobody uses. A match that is on always ends by itself. */
  private sweep(): void {
    this.guesses = new Map();
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      if (this.isPlaying(room)) continue;
      if (now - room.touched > UNUSED) {
        this.remove(room, 'Nothing happened here for a long time, so the match was closed.');
        continue;
      }
      for (const guest of [...room.guests]) if (!guest.link && now - guest.since > EMPTY_SEAT) this.leave(room, guest, '');
    }
  }

  /** Finds place for one more room, if need be by closing the one that was left alone the longest. */
  private makeRoom(): void {
    if (this.rooms.size < this.options.maxRooms) return;
    const [spare] = [...this.rooms.values()].filter((room) => !this.isPlaying(room) && !room.guests.some((guest) => guest.link)).sort((a, b) => a.touched - b.touched);
    if (!spare) throw new Refusal('The server is full right now. Try again later.');
    this.remove(spare, '');
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  /** Asked before a code or key is looked at. An address that got too many wrong is not told about any more of them. */
  private readonly triedTooMuch = ({ address }: Link): boolean => (this.guesses.get(address) ?? 0) >= GUESSES;
  private mayGuess(link: Link): void {
    if (this.triedTooMuch(link)) throw new Refusal('Too many tries. Wait a minute.');
  }
  private wrong({ address }: Link): void {
    this.guesses.set(address, (this.guesses.get(address) ?? 0) + 1);
  }
}
