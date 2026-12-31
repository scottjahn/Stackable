/** A match on a server, with the same face as one on this device. */
import { COMMANDS, printOf, step, type Game, type GameEvent, type Input, type Rows } from '../../engine';
import type { Hands } from '../hands';
import { STEP_MS, type Happened, type Match, type Phase, type Player } from '../match';
import { inputOf, PRINT_EVERY, REPORT, TAKE, type ClientMessage, type Key, type OnlinePhase, type SeenKey, type ServerMessage } from './protocol';

type MatchMessage = Extract<ServerMessage, { type: 'match' }>;

/** After a longer pause than this the match goes on from where it was, and the server sees that this player was away. */
const LONGEST_FRAME = 1000;
/** Steps others are shown behind what is known of them, so that they move evenly. */
const BEHIND = 8;

export class OnlineMatch implements Match {
  mine = 0;
  players: Player[] = [];
  phase: Phase = { name: 'ready', seconds: 3 };
  /** Watching only: this player came during the match. */
  watching = false;
  readonly number: number;
  private epoch = 0;
  private rows: Rows[] = [];
  private keys: Key[] = [];
  /** What others did that is not on screen yet, and how far it goes. */
  private seen: { keys: SeenKey[]; until: number }[] = [];
  private left = 0;
  private rest = 0;
  private slack = 0;
  private outs: Happened[] = [];

  constructor(message: MatchMessage, private readonly send: (message: ClientMessage) => void) {
    this.number = message.number;
    this.take(message);
  }

  /** Everything as the server has it. */
  take(message: MatchMessage): void {
    this.epoch = message.epoch;
    this.watching = message.me === null;
    // Whoever watches has nobody at the big board, so the first player gets it.
    this.mine = message.me ?? 0;
    this.players = message.players.map((player) => ({ ...player, received: 0, target: null }));
    this.players[this.mine].target = message.target;
    this.rows = [...message.rows];
    this.keys = [];
    this.seen = message.players.map(({ game }) => ({ keys: [], until: game.step }));
    this.setPhase(message.phase);
  }

  setPhase(phase: OnlinePhase, away: number[] = []): void {
    this.players.forEach((player, n) => (player.away = away.includes(n)));
    if (phase.name === 'ready') {
      this.report();
      this.left = phase.ms;
      this.phase = { name: 'ready', seconds: Math.ceil(phase.ms / 1000) };
    } else if (phase.name === 'waiting') {
      this.report();
      this.left = phase.ms;
      this.phase = { name: 'waiting', who: phase.who, seconds: Math.ceil(phase.ms / 1000) };
    } else {
      this.phase = { name: phase.name };
    }
  }

  /** The connection broke. The server stops the match too, and says how it stands after the next connection. */
  lost(): void {
    if (this.phase.name !== 'over') this.phase = { name: 'waiting', who: 'the connection', seconds: 0 };
  }

  sentRows(rows: Rows): void {
    this.rows.push(rows);
  }

  see(players: Extract<ServerMessage, { type: 'seen' }>['players']): void {
    for (const [player, until, keys] of players) {
      if (player === this.mine && !this.watching) continue;
      this.seen[player].keys.push(...keys);
      this.seen[player].until = until;
    }
  }

  out(player: number, place: number): void {
    const one = this.players[player];
    one.place = place;
    one.alive = place === 1;
  }

  pick(target: number | null): void {
    this.players[this.mine].target = target;
    this.send({ type: 'target', player: target });
  }

  frame(ms: number, hands: Hands): Happened[] {
    const happened = this.outs.splice(0);
    if (this.phase.name === 'ready' || this.phase.name === 'waiting') {
      this.left -= ms;
      if (this.phase.name === 'waiting') this.phase = { ...this.phase, seconds: Math.max(0, Math.ceil(this.left / 1000)) };
      else if (this.left > 0) this.phase = { name: 'ready', seconds: Math.ceil(this.left / 1000) };
      else {
        this.phase = { name: 'playing' };
        this.rest = 0;
        hands.settle();
      }
    } else if (this.phase.name === 'playing') {
      this.rest = ms > LONGEST_FRAME ? 0 : this.rest + ms;
      while (this.rest >= STEP_MS) {
        this.rest -= STEP_MS;
        this.playStep(hands, happened);
      }
    }
    this.slack = Math.min(LONGEST_FRAME, this.slack + ms);
    while (this.slack >= STEP_MS) {
      this.slack -= STEP_MS;
      this.showOthers(happened);
    }
    return happened;
  }

  private playStep(hands: Hands, happened: Happened[]): void {
    const { game } = this.players[this.mine];
    if (this.watching || game.over || !this.players[this.mine].alive) return;
    const at = game.step;
    const inputs: Input[] = [];
    for (const rows of this.rows.splice(0)) {
      this.keys.push([at, TAKE]);
      inputs.push(rows);
    }
    for (const command of hands.take()) {
      this.keys.push([at, COMMANDS.indexOf(command)]);
      inputs.push(command);
    }
    for (const event of step(game, inputs)) happened.push({ player: this.mine, event });
    if (game.over) this.report(at + 1);
    else if (game.step % REPORT === 0) this.report();
  }

  private report(until = this.players[this.mine].game.step): void {
    if (this.watching || !this.players[this.mine].alive) return;
    const { game } = this.players[this.mine];
    this.send({ type: 'play', epoch: this.epoch, step: until, keys: this.keys, ...(!game.over && game.step % PRINT_EVERY === 0 ? { print: printOf(game) } : {}) });
    this.keys = [];
  }

  /** One step for everybody else, or more for someone who has fallen behind. */
  private showOthers(happened: Happened[]): void {
    this.players.forEach(({ game }, player) => {
      if (player === this.mine && !this.watching) return;
      const seen = this.seen[player];
      const waiting = seen.until - game.step;
      // Near the end of what is known, wait for more, unless nothing more is coming.
      let steps = waiting > BEHIND ? 1 + Math.floor((waiting - BEHIND) / 6) : waiting > 0 && this.phase.name !== 'playing' ? 1 : waiting > BEHIND / 2 ? 1 : 0;
      for (; steps > 0 && !game.over; steps--) for (const event of follow(game, seen.keys)) happened.push({ player, event });
      if (!game.over && seen.keys.length && seen.keys[0][0] === game.step && waiting <= 0) for (const event of follow(game, seen.keys)) happened.push({ player, event });
    });
  }
}

function follow(game: Game, keys: SeenKey[]): GameEvent[] {
  const inputs: Input[] = [];
  while (keys.length && keys[0][0] <= game.step) inputs.push(inputOf(keys.shift()!));
  return step(game, inputs);
}
