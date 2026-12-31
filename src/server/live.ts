/**
 * One match of two to eight players, as the server plays it along. It knows no sockets and no clock: times are handed in,
 * so tests can play whole matches in no time.
 *
 * Every player has a time line of their own, in steps. When somebody's connection breaks, everybody stops where they are, and
 * goes on from there after a countdown.
 */
import { branch, makeRows, newGame, printOf, step, targetOf, type Attack, type Game, type Input, type Rows } from '../engine';
import { inputOf, TAKE, type ClientMessage, type OnlinePhase, type SeenKey, type ServerMessage } from '../game/online/protocol';

const STEPS_PER_MS = 0.06;
/** Before a match and after a break. */
export const COUNTDOWN = 3000;
/** Steps a page may be ahead of the server's clock, for clocks that differ and messages that bunch up. */
const AHEAD = 60;
/** Someone who is this many steps behind is away. */
const BEHIND = 120;
/** Rows have to be taken in within so many steps of having been sent. After too many reminders the player is out. */
const TAKE_WITHIN = 180;
const REMINDERS = 3;
/** How long others wait for one player, in all, when only two are left and when there are more. A break costs a little at least. */
export const PATIENCE = { two: 30_000, more: 10_000 };
const LEAST = 3000;

interface Live {
  name: string;
  game: Game;
  alive: boolean;
  place: number | null;
  received: number;
  target: number | null;
  epoch: number;
  /** Where the player's time line and the clock last met. */
  base: { step: number; at: number };
  /** Rows on their way over the network, and the step the player was at. */
  sent: { rows: Rows; at: number }[];
  reminders: number;
  linked: boolean;
  away: boolean;
  /** Milliseconds others have waited for this player. */
  spent: number;
  /** Keys that the others have not been shown yet. */
  news: SeenKey[];
  shown: number;
}

export interface LiveOptions {
  number: number;
  names: string[];
  attack: Attack;
  seed: number;
  now: number;
  /** To one player, or to everybody in the room when `player` is null. */
  send(player: number | null, message: ServerMessage): void;
  log(message: string): void;
}

export class LiveMatch {
  readonly players: Live[];
  private phase: 'ready' | 'playing' | 'waiting' | 'over' = 'ready';
  /** When a countdown ends, or when the break began. */
  private at: number;
  private last: number;
  private chance: number;

  constructor(private readonly options: LiveOptions) {
    const { names, attack, seed, now } = options;
    this.at = now + COUNTDOWN;
    this.last = now;
    this.chance = branch(seed, 3);
    this.players = names.map((name) => ({
      name, game: newGame({ mode: 'versus', attack, seed, level: 1 }), alive: true, place: null, received: 0, target: null, epoch: 0, base: { step: 0, at: this.at },
      sent: [], reminders: 0, linked: true, away: false, spent: 0, news: [], shown: 0,
    }));
  }

  get over(): boolean {
    return this.phase === 'over';
  }
  private get living(): Live[] {
    return this.players.filter((player) => player.alive);
  }
  private get patience(): number {
    return this.living.length > 2 ? PATIENCE.more : PATIENCE.two;
  }

  private phaseNow(now: number): { phase: OnlinePhase; away: number[] } {
    const away = this.players.flatMap((player, n) => (player.alive && player.away ? [n] : []));
    if (this.phase === 'ready') return { phase: { name: 'ready', ms: Math.max(0, this.at - now), who: '' }, away };
    if (this.phase !== 'waiting') return { phase: { name: this.phase }, away };
    const gone = away.map((n) => this.players[n]);
    const ms = Math.max(0, this.patience - Math.min(...gone.map(({ spent }) => spent)));
    return { phase: { name: 'waiting', ms, who: gone.map(({ name }) => name).join(', ') }, away };
  }

  /** Everything, for someone who has just come or whose page did not agree with the server. */
  show(player: number | null, now: number, send = (message: ServerMessage) => this.options.send(player, message)): void {
    // Others are told first of what this message already has in it.
    this.flush();
    const me = player === null ? null : this.players[player];
    if (me) {
      me.epoch++;
      for (const one of me.sent) one.at = me.game.step;
    }
    send({
      type: 'match', number: this.options.number, epoch: me?.epoch ?? 0, me: player, target: me?.target ?? null, rows: me?.sent.map(({ rows }) => rows) ?? [],
      players: this.players.map(({ name, game, alive, place, away }) => ({ name, game, alive, place, away })), phase: this.phaseNow(now).phase,
    });
  }

  /** A player's connection has come or gone. */
  link(player: number, linked: boolean, now: number): void {
    const one = this.players[player];
    one.linked = linked;
    if (linked) this.here(player, now);
    else if (one.alive && this.phase !== 'over') this.wait(one, now);
  }

  here(player: number, now: number): void {
    const one = this.players[player];
    if (!one.away || !one.linked) return;
    one.away = false;
    if (this.phase === 'waiting') this.goOn(now);
  }

  target(player: number, target: number | null): void {
    if (target === null || (target < this.players.length && target !== player)) this.players[player].target = target;
  }

  leave(player: number, now: number): void {
    if (this.phase === 'over' || !this.players[player].alive) return;
    this.out(player);
    if (!this.over && this.phase === 'waiting') this.goOn(now);
  }

  /** Called many times a second. */
  tick(now: number): void {
    const passed = now - this.last;
    this.last = now;
    if (this.phase === 'ready' && now >= this.at) this.phase = 'playing';
    if (this.phase === 'playing') {
      for (const player of this.living) {
        if (this.over) break;
        if ((now - player.base.at) * STEPS_PER_MS - (player.game.step - player.base.step) > BEHIND) this.wait(player, now);
      }
    } else if (this.phase === 'waiting') {
      for (const player of this.living) {
        if (!player.away) continue;
        player.spent += passed;
        if (player.spent < this.patience) continue;
        this.out(this.players.indexOf(player));
        if (this.over) break;
      }
      if (!this.over) this.goOn(now);
    }
    this.flush();
  }

  private wait(player: Live, now: number): void {
    if (player.away) return;
    player.spent += LEAST;
    // Also for someone who comes back at once every time, only to stop again.
    if (player.spent > this.patience) return this.out(this.players.indexOf(player));
    player.away = true;
    if (this.phase !== 'waiting') {
      this.phase = 'waiting';
      this.at = now;
    }
    this.options.send(null, { type: 'phase', ...this.phaseNow(now) });
  }

  /** Counts down as soon as nobody is missing any more. */
  private goOn(now: number): void {
    if (!this.living.some((player) => player.away)) {
      this.phase = 'ready';
      this.at = now + COUNTDOWN;
      for (const player of this.players) player.base = { step: player.game.step, at: this.at };
      this.options.send(null, { type: 'phase', ...this.phaseNow(now) });
    }
  }

  /** Plays a player's keys along. */
  play(player: number, message: Extract<ClientMessage, { type: 'play' }>, now: number): void {
    const one = this.players[player];
    const { game } = one;
    if (this.over || !one.alive || message.epoch !== one.epoch) return;
    const clock = this.phase === 'waiting' ? this.at : now;
    const allowed = one.base.step + Math.max(0, (clock - one.base.at) * STEPS_PER_MS) + AHEAD;
    if (message.step > allowed || message.step < game.step) return this.disagree(player, `is at step ${message.step} instead of ${Math.round(allowed)} at most`, now);
    let next = 0;
    while (game.step < message.step && one.alive && !this.over) {
      const inputs: Input[] = [];
      for (; next < message.keys.length && message.keys[next][0] === game.step; next++) {
        const [at, code] = message.keys[next];
        let key: SeenKey = [at, code];
        if (code === TAKE) {
          const rows = one.sent.shift()?.rows;
          if (!rows) return this.disagree(player, 'took rows that nobody sent', now);
          one.reminders = 0;
          key = [at, TAKE, rows.rows, rows.hole];
        }
        one.news.push(key);
        inputs.push(inputOf(key));
      }
      for (const event of step(game, inputs)) {
        if (event.type === 'attack') this.attack(player, event.rows);
        if (event.type === 'over') this.out(player);
      }
      // A step in which a game ends is not counted.
      if (game.over) break;
    }
    if (!one.alive || this.over) return;
    if (next < message.keys.length) return this.disagree(player, 'sent keys out of order', now);
    if (message.print !== undefined && message.print !== printOf(game)) return this.disagree(player, `has another board at step ${game.step}`, now);
    if (one.sent.length && game.step - one.sent[0].at > TAKE_WITHIN) {
      if (++one.reminders >= REMINDERS) this.out(player);
      else this.disagree(player, 'did not take the rows it was sent', now);
    }
  }

  /** The server is right. The page gets everything again and goes on from there. */
  private disagree(player: number, why: string, now: number): void {
    this.options.log(`${this.players[player].name} ${why}`);
    this.show(player, now);
  }

  private attack(from: number, rows: number): void {
    const to = targetOf(this.players, from);
    if (to === null) return;
    const [chance, made] = makeRows(this.chance, rows);
    this.chance = chance;
    const target = this.players[to];
    target.received += rows;
    target.sent.push({ rows: made, at: target.game.step });
    this.options.send(to, { type: 'rows', rows: made });
  }

  private out(player: number): void {
    const one = this.players[player];
    one.alive = false;
    one.away = false;
    const left = this.living;
    one.place = left.length + 1;
    // The others see how it ended before they are told.
    this.flush();
    this.options.send(null, { type: 'out', player, place: one.place });
    if (left.length > 1) return;
    this.phase = 'over';
    if (left[0]) {
      left[0].place = 1;
      this.options.send(null, { type: 'out', player: this.players.indexOf(left[0]), place: 1 });
    }
    this.options.send(null, { type: 'phase', phase: { name: 'over' }, away: [] });
  }

  /** Shows everybody what the others did. */
  private flush(): void {
    const changed = this.players.flatMap((player, n): [number, number, SeenKey[]][] => {
      if (player.game.step === player.shown && !player.news.length) return [];
      const news = player.news;
      player.news = [];
      player.shown = player.game.step;
      return [[n, player.game.step, news]];
    });
    if (changed.length) this.options.send(null, { type: 'seen', players: changed });
  }
}
